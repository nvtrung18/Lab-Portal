package com.web.labportalbackend.ai.rag.service;

import com.web.labportalbackend.ai.rag.dto.response.AiRagExtractedTextResponse;
import java.awt.image.BufferedImage;
import java.io.ByteArrayInputStream;
import java.io.IOException;
import java.io.InputStream;
import java.nio.ByteBuffer;
import java.nio.charset.CharacterCodingException;
import java.nio.charset.CodingErrorAction;
import java.nio.charset.StandardCharsets;
import java.util.ArrayList;
import java.util.List;
import java.util.Locale;
import java.util.Set;
import java.util.concurrent.Semaphore;
import java.util.concurrent.TimeUnit;
import java.util.zip.ZipEntry;
import java.util.zip.ZipInputStream;
import javax.imageio.ImageIO;
import javax.xml.stream.XMLInputFactory;
import javax.xml.stream.XMLStreamConstants;
import javax.xml.stream.XMLStreamException;
import javax.xml.stream.XMLStreamReader;
import org.apache.pdfbox.Loader;
import org.apache.pdfbox.pdmodel.PDDocument;
import org.apache.pdfbox.rendering.ImageType;
import org.apache.pdfbox.rendering.PDFRenderer;
import org.apache.pdfbox.text.PDFTextStripper;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.stereotype.Component;
import org.springframework.web.multipart.MultipartFile;

/**
 * Turns an uploaded PDF, DOCX, image or plain-text file into text for RAG ingestion. It only extracts: nothing is
 * stored, and the administrator reviews the text before it is ingested. Every limit rejects the file instead of
 * truncating, because silently dropping content would make the knowledge base incomplete without anyone noticing.
 *
 * <p>Scanned PDF pages (no text layer) and images go through OCR. OCR is slow and memory hungry, so only one OCR job
 * runs at a time, pages are rendered one by one, and the page count and total time are bounded.
 */
@Component
public class AiRagFileTextExtractor {

    static final long MAX_FILE_BYTES = 10L * 1024 * 1024;
    static final int MAX_TEXT_CHARACTERS = 512_000;
    static final int MAX_PDF_PAGES = 500;
    static final long MAX_DOCX_XML_BYTES = 30L * 1024 * 1024;
    static final long MAX_IMAGE_PIXELS = 40_000_000L;
    private static final String WORD_NAMESPACE = "http://schemas.openxmlformats.org/wordprocessingml/2006/main";
    private static final Set<String> TEXT_EXTENSIONS = Set.of("txt", "md", "csv", "json");
    private static final Set<String> IMAGE_EXTENSIONS = Set.of("png", "jpg", "jpeg");
    private static final long OCR_QUEUE_WAIT_SECONDS = 3;

    private final AiRagOcrEngine ocr;
    private final int ocrMaxPages;
    private final float ocrDpi;
    private final long ocrTimeoutNanos;
    private final Semaphore ocrSlot = new Semaphore(1);

    @Autowired
    public AiRagFileTextExtractor(
            AiRagOcrEngine ocr,
            @Value("${app.rag.ocr.max-pages:30}") int ocrMaxPages,
            @Value("${app.rag.ocr.dpi:250}") int ocrDpi,
            @Value("${app.rag.ocr.timeout-seconds:240}") long ocrTimeoutSeconds) {
        this.ocr = ocr;
        this.ocrMaxPages = ocrMaxPages;
        this.ocrDpi = ocrDpi;
        this.ocrTimeoutNanos = TimeUnit.SECONDS.toNanos(ocrTimeoutSeconds);
    }

    public AiRagExtractedTextResponse extract(MultipartFile file) {
        if (file == null || file.isEmpty()) {
            throw new IllegalArgumentException("RAG file is required");
        }
        if (file.getSize() > MAX_FILE_BYTES) {
            throw new IllegalArgumentException("RAG file is too large");
        }
        String fileName = safeFileName(file.getOriginalFilename());
        String extension = extensionOf(fileName);
        byte[] bytes;
        try {
            bytes = file.getBytes();
        } catch (IOException ex) {
            throw new IllegalArgumentException("RAG file could not be read");
        }
        String format;
        String raw;
        if ("pdf".equals(extension)) {
            requireSignature(bytes, new byte[]{'%', 'P', 'D', 'F'});
            format = "PDF";
            raw = extractPdf(bytes);
        } else if ("docx".equals(extension)) {
            requireSignature(bytes, new byte[]{'P', 'K'});
            format = "DOCX";
            raw = extractDocx(bytes);
        } else if (IMAGE_EXTENSIONS.contains(extension)) {
            requireSignature(bytes, "png".equals(extension)
                    ? new byte[]{(byte) 0x89, 'P', 'N', 'G'}
                    : new byte[]{(byte) 0xFF, (byte) 0xD8, (byte) 0xFF});
            format = "IMAGE";
            raw = extractImage(bytes);
        } else if (TEXT_EXTENSIONS.contains(extension)) {
            format = "TEXT";
            raw = extractText(bytes);
        } else {
            throw new IllegalArgumentException("RAG file type is not supported");
        }
        String text = clean(raw);
        if (text.isBlank()) {
            throw new IllegalArgumentException("RAG file has no extractable text");
        }
        if (text.length() > MAX_TEXT_CHARACTERS) {
            throw new IllegalArgumentException("RAG extracted text is too long");
        }
        return new AiRagExtractedTextResponse(fileName, format, text, text.length());
    }

    private String extractPdf(byte[] bytes) {
        try (PDDocument document = Loader.loadPDF(bytes)) {
            if (document.isEncrypted()) {
                throw new IllegalArgumentException("RAG file could not be read");
            }
            int pageCount = Math.min(document.getNumberOfPages(), MAX_PDF_PAGES);
            PDFTextStripper stripper = new PDFTextStripper();
            stripper.setSortByPosition(true);
            String[] pages = new String[pageCount];
            List<Integer> scanned = new ArrayList<>();
            for (int index = 0; index < pageCount; index++) {
                stripper.setStartPage(index + 1);
                stripper.setEndPage(index + 1);
                pages[index] = stripper.getText(document).strip();
                if (pages[index].isEmpty()) {
                    scanned.add(index);
                }
            }
            if (!scanned.isEmpty()) {
                recognizeScannedPages(document, pages, scanned);
            }
            // The chunker treats a form feed as a page boundary, so citations keep their page numbers.
            return String.join("\f", pages);
        } catch (IOException ex) {
            throw new IllegalArgumentException("RAG file could not be read");
        }
    }

    /** Fills in pages that have no text layer by OCR. A mostly-text PDF with a few blank pages is left alone. */
    private void recognizeScannedPages(PDDocument document, String[] pages, List<Integer> scanned) throws IOException {
        boolean everyPageScanned = scanned.size() == pages.length;
        if (!ocr.available()) {
            if (everyPageScanned) {
                throw new IllegalArgumentException("RAG OCR is not available");
            }
            return;
        }
        if (scanned.size() > ocrMaxPages) {
            throw new IllegalArgumentException("RAG file needs OCR on too many pages");
        }
        acquireOcrSlot();
        try {
            long deadline = System.nanoTime() + ocrTimeoutNanos;
            PDFRenderer renderer = new PDFRenderer(document);
            for (int index : scanned) {
                if (System.nanoTime() > deadline) {
                    throw new IllegalArgumentException("RAG OCR timed out");
                }
                BufferedImage image = renderer.renderImageWithDPI(index, ocrDpi, ImageType.GRAY);
                pages[index] = recognize(image);
            }
        } finally {
            ocrSlot.release();
        }
    }

    private String extractImage(byte[] bytes) {
        if (!ocr.available()) {
            throw new IllegalArgumentException("RAG OCR is not available");
        }
        BufferedImage image;
        try {
            image = ImageIO.read(new ByteArrayInputStream(bytes));
        } catch (IOException | RuntimeException ex) {
            throw new IllegalArgumentException("RAG file could not be read");
        }
        if (image == null) {
            throw new IllegalArgumentException("RAG file content does not match its type");
        }
        if ((long) image.getWidth() * image.getHeight() > MAX_IMAGE_PIXELS) {
            throw new IllegalArgumentException("RAG file is too large");
        }
        acquireOcrSlot();
        try {
            return recognize(image);
        } finally {
            ocrSlot.release();
        }
    }

    private void acquireOcrSlot() {
        try {
            if (!ocrSlot.tryAcquire(OCR_QUEUE_WAIT_SECONDS, TimeUnit.SECONDS)) {
                throw new IllegalStateException("RAG OCR is busy");
            }
        } catch (InterruptedException ex) {
            Thread.currentThread().interrupt();
            throw new IllegalStateException("RAG OCR is busy");
        }
    }

    private String recognize(BufferedImage image) {
        try {
            return ocr.recognize(image).strip();
        } finally {
            image.flush();
        }
    }

    private static String extractDocx(byte[] bytes) {
        try (ZipInputStream zip = new ZipInputStream(new ByteArrayInputStream(bytes))) {
            ZipEntry entry;
            while ((entry = zip.getNextEntry()) != null) {
                if ("word/document.xml".equals(entry.getName())) {
                    return readWordXml(new BoundedInputStream(zip, MAX_DOCX_XML_BYTES));
                }
            }
        } catch (IOException | XMLStreamException ex) {
            throw new IllegalArgumentException("RAG file could not be read");
        }
        throw new IllegalArgumentException("RAG file content does not match its type");
    }

    private static String readWordXml(InputStream xml) throws XMLStreamException {
        XMLInputFactory factory = XMLInputFactory.newFactory();
        factory.setProperty(XMLInputFactory.SUPPORT_DTD, false);
        factory.setProperty(XMLInputFactory.IS_SUPPORTING_EXTERNAL_ENTITIES, false);
        XMLStreamReader reader = factory.createXMLStreamReader(xml);
        StringBuilder out = new StringBuilder();
        try {
            boolean inText = false;
            while (reader.hasNext()) {
                int event = reader.next();
                if (event == XMLStreamConstants.START_ELEMENT && WORD_NAMESPACE.equals(reader.getNamespaceURI())) {
                    switch (reader.getLocalName()) {
                        case "t" -> inText = true;
                        case "tab" -> out.append('\t');
                        case "br" -> out.append("page".equals(reader.getAttributeValue(WORD_NAMESPACE, "type")) ? '\f' : '\n');
                        default -> { }
                    }
                } else if (event == XMLStreamConstants.END_ELEMENT && WORD_NAMESPACE.equals(reader.getNamespaceURI())) {
                    if ("t".equals(reader.getLocalName())) {
                        inText = false;
                    } else if ("p".equals(reader.getLocalName())) {
                        out.append("\n\n");
                    }
                } else if (inText && (event == XMLStreamConstants.CHARACTERS || event == XMLStreamConstants.CDATA)) {
                    out.append(reader.getText());
                }
                if (out.length() > MAX_TEXT_CHARACTERS * 2L) {
                    throw new IllegalArgumentException("RAG extracted text is too long");
                }
            }
        } finally {
            reader.close();
        }
        return out.toString();
    }

    private static String extractText(byte[] bytes) {
        try {
            String text = StandardCharsets.UTF_8.newDecoder()
                    .onMalformedInput(CodingErrorAction.REPORT)
                    .onUnmappableCharacter(CodingErrorAction.REPORT)
                    .decode(ByteBuffer.wrap(bytes))
                    .toString();
            return text.startsWith("﻿") ? text.substring(1) : text;
        } catch (CharacterCodingException ex) {
            throw new IllegalArgumentException("RAG file content does not match its type");
        }
    }

    private static void requireSignature(byte[] bytes, byte[] signature) {
        if (bytes.length < signature.length) {
            throw new IllegalArgumentException("RAG file content does not match its type");
        }
        for (int i = 0; i < signature.length; i++) {
            if (bytes[i] != signature[i]) {
                throw new IllegalArgumentException("RAG file content does not match its type");
            }
        }
    }

    /** Normalizes line endings, drops control characters other than tab/newline/form feed, and trims blank edges. */
    static String clean(String raw) {
        StringBuilder out = new StringBuilder(raw.length());
        String text = raw.replace("\r\n", "\n").replace('\r', '\n');
        for (int i = 0; i < text.length(); i++) {
            char c = text.charAt(i);
            if (c == '\n' || c == '\t' || c == '\f' || (c >= 0x20 && c != 0x7F)) {
                out.append(c);
            }
        }
        return out.toString().replaceAll("\n{3,}", "\n\n").strip();
    }

    private static String safeFileName(String original) {
        String name = original == null ? "" : original.replace('\\', '/');
        name = name.substring(name.lastIndexOf('/') + 1).strip();
        if (name.isEmpty()) {
            throw new IllegalArgumentException("RAG file type is not supported");
        }
        return name.length() > 255 ? name.substring(name.length() - 255) : name;
    }

    private static String extensionOf(String fileName) {
        int dot = fileName.lastIndexOf('.');
        return dot < 0 ? "" : fileName.substring(dot + 1).toLowerCase(Locale.ROOT);
    }

    /** Stops reading once more than {@code limit} bytes were produced, so a small ZIP cannot expand without bound. */
    private static final class BoundedInputStream extends InputStream {
        private final InputStream delegate;
        private final long limit;
        private long count;

        BoundedInputStream(InputStream delegate, long limit) {
            this.delegate = delegate;
            this.limit = limit;
        }

        @Override
        public int read() throws IOException {
            int value = delegate.read();
            if (value >= 0 && ++count > limit) {
                throw new IOException("Entry exceeds the allowed size");
            }
            return value;
        }

        @Override
        public int read(byte[] buffer, int offset, int length) throws IOException {
            int read = delegate.read(buffer, offset, length);
            if (read > 0 && (count += read) > limit) {
                throw new IOException("Entry exceeds the allowed size");
            }
            return read;
        }
    }
}
