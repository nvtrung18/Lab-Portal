package com.web.labportalbackend.ai.rag.service;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertThrows;
import static org.junit.jupiter.api.Assertions.assertTrue;

import com.web.labportalbackend.ai.rag.dto.response.AiRagExtractedTextResponse;
import java.io.ByteArrayOutputStream;
import java.nio.charset.StandardCharsets;
import java.util.zip.ZipEntry;
import java.util.zip.ZipOutputStream;
import org.apache.pdfbox.pdmodel.PDDocument;
import org.apache.pdfbox.pdmodel.PDPage;
import org.apache.pdfbox.pdmodel.PDPageContentStream;
import org.apache.pdfbox.pdmodel.font.PDType1Font;
import org.apache.pdfbox.pdmodel.font.Standard14Fonts;
import org.junit.jupiter.api.Test;
import org.springframework.mock.web.MockMultipartFile;

class AiRagFileTextExtractorTest {

    private final AiRagFileTextExtractor extractor = new AiRagFileTextExtractor(new NoOcr(), 30, 150, 240);

    /** Engine that is not installed: scanned files must be reported, never fail unexpectedly. */
    private static final class NoOcr implements AiRagOcrEngine {
        @Override public boolean available() { return false; }
        @Override public String recognize(java.awt.image.BufferedImage image) { throw new IllegalStateException(); }
    }

    @Test
    void extractsUtf8TextAndStripsBomAndControlCharacters() {
        byte[] body = ("﻿Quy định an toàn\r\n\r\n\r\n\r\nĐeo kính bảo hộ\u0000.").getBytes(StandardCharsets.UTF_8);

        AiRagExtractedTextResponse result = extractor.extract(file("quy-dinh.md", body));

        assertEquals("TEXT", result.format());
        assertEquals("quy-dinh.md", result.fileName());
        assertEquals("Quy định an toàn\n\nĐeo kính bảo hộ.", result.text());
        assertEquals(result.text().length(), result.characters());
    }

    @Test
    void extractsParagraphsTabsAndPageBreaksFromDocx() throws Exception {
        String xml = "<w:document xmlns:w=\"http://schemas.openxmlformats.org/wordprocessingml/2006/main\"><w:body>"
                + "<w:p><w:r><w:t>Điều 1</w:t></w:r><w:r><w:tab/><w:t xml:space=\"preserve\"> Phạm vi</w:t></w:r></w:p>"
                + "<w:p><w:r><w:br w:type=\"page\"/><w:t>Điều 2</w:t></w:r></w:p>"
                + "</w:body></w:document>";

        AiRagExtractedTextResponse result = extractor.extract(file("quy-che.docx", docx(xml)));

        assertEquals("DOCX", result.format());
        assertTrue(result.text().contains("Điều 1\t Phạm vi"), result.text());
        assertTrue(result.text().contains("\fĐiều 2"), "page break must become a form feed");
    }

    @Test
    void extractsTextPagePerFormFeedFromPdf() throws Exception {
        AiRagExtractedTextResponse result = extractor.extract(file("huong-dan.pdf", pdf("First page", "Second page")));

        assertEquals("PDF", result.format());
        assertTrue(result.text().contains("First page"), result.text());
        assertTrue(result.text().contains("Second page"), result.text());
        assertEquals(1, result.text().chars().filter(c -> c == '\f').count(), "one boundary between two pages");
    }

    @Test
    void rejectsUnsupportedMismatchedEmptyAndOversizedFiles() throws Exception {
        assertMessage("RAG file type is not supported", () -> extractor.extract(file("macro.exe", new byte[]{1, 2, 3})));
        assertMessage("RAG file type is not supported", () -> extractor.extract(file("noext", "x".getBytes())));
        assertMessage("RAG file content does not match its type",
                () -> extractor.extract(file("fake.pdf", "not a pdf".getBytes())));
        assertMessage("RAG file content does not match its type",
                () -> extractor.extract(file("fake.docx", "not a zip".getBytes())));
        assertMessage("RAG file content does not match its type",
                () -> extractor.extract(file("binary.txt", new byte[]{(byte) 0xC3, (byte) 0x28})));
        assertMessage("RAG file content does not match its type",
                () -> extractor.extract(file("empty-zip.docx", docx(null))));
        assertMessage("RAG file has no extractable text", () -> extractor.extract(file("blank.txt", " \n\t ".getBytes())));
        assertMessage("RAG file is required", () -> extractor.extract(file("empty.txt", new byte[0])));
        assertMessage("RAG extracted text is too long",
                () -> extractor.extract(file("long.txt", "a".repeat(AiRagFileTextExtractor.MAX_TEXT_CHARACTERS + 1).getBytes())));
        assertMessage("RAG file is too large",
                () -> extractor.extract(file("huge.txt", new byte[(int) AiRagFileTextExtractor.MAX_FILE_BYTES + 1])));
    }

    @Test
    void usesOnlyTheBaseNameOfTheUploadedFile() {
        AiRagExtractedTextResponse result = extractor.extract(file("..\\..\\etc/secret.txt", "hello".getBytes()));

        assertEquals("secret.txt", result.fileName());
    }

    private static MockMultipartFile file(String name, byte[] bytes) {
        return new MockMultipartFile("file", name, null, bytes);
    }

    private static void assertMessage(String expected, org.junit.jupiter.api.function.Executable action) {
        assertEquals(expected, assertThrows(IllegalArgumentException.class, action).getMessage());
    }

    private static byte[] docx(String documentXml) throws Exception {
        ByteArrayOutputStream out = new ByteArrayOutputStream();
        try (ZipOutputStream zip = new ZipOutputStream(out)) {
            zip.putNextEntry(new ZipEntry(documentXml == null ? "other.xml" : "word/document.xml"));
            zip.write((documentXml == null ? "<x/>" : documentXml).getBytes(StandardCharsets.UTF_8));
            zip.closeEntry();
        }
        return out.toByteArray();
    }

    private static byte[] pdf(String... pageTexts) throws Exception {
        try (PDDocument document = new PDDocument(); ByteArrayOutputStream out = new ByteArrayOutputStream()) {
            PDType1Font font = new PDType1Font(Standard14Fonts.FontName.HELVETICA);
            for (String text : pageTexts) {
                PDPage page = new PDPage();
                document.addPage(page);
                try (PDPageContentStream content = new PDPageContentStream(document, page)) {
                    content.beginText();
                    content.setFont(font, 12);
                    content.newLineAtOffset(72, 700);
                    content.showText(text);
                    content.endText();
                }
            }
            document.save(out);
            return out.toByteArray();
        }
    }
}
