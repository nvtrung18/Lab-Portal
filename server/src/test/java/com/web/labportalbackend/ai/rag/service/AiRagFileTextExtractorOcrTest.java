package com.web.labportalbackend.ai.rag.service;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertThrows;
import static org.junit.jupiter.api.Assertions.assertTrue;
import static org.junit.jupiter.api.Assumptions.assumeTrue;

import com.web.labportalbackend.ai.rag.dto.response.AiRagExtractedTextResponse;
import java.awt.Color;
import java.awt.Font;
import java.awt.Graphics2D;
import java.awt.image.BufferedImage;
import java.io.ByteArrayOutputStream;
import java.util.ArrayList;
import java.util.List;
import java.util.concurrent.CountDownLatch;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;
import java.util.concurrent.Future;
import java.util.concurrent.TimeUnit;
import javax.imageio.ImageIO;
import org.apache.pdfbox.pdmodel.PDDocument;
import org.apache.pdfbox.pdmodel.PDPage;
import org.apache.pdfbox.pdmodel.PDPageContentStream;
import org.apache.pdfbox.pdmodel.font.PDType1Font;
import org.apache.pdfbox.pdmodel.font.Standard14Fonts;
import org.junit.jupiter.api.Test;
import org.springframework.mock.web.MockMultipartFile;

class AiRagFileTextExtractorOcrTest {

    /** Records every call; page text is "OCR n" so the order of recognized pages can be asserted. */
    private static final class FakeOcr implements AiRagOcrEngine {
        final boolean available;
        final List<Integer> widths = new ArrayList<>();

        FakeOcr(boolean available) { this.available = available; }

        @Override public boolean available() { return available; }

        @Override public String recognize(BufferedImage image) {
            widths.add(image.getWidth());
            return "OCR " + widths.size();
        }
    }

    @Test
    void scannedPdfPagesAreRecognizedInOrderAndSeparatedByFormFeed() throws Exception {
        FakeOcr ocr = new FakeOcr(true);

        AiRagExtractedTextResponse result = extractor(ocr, 30).extract(pdfFile("scan.pdf", null, null, null));

        assertEquals("OCR 1\fOCR 2\fOCR 3", result.text());
        assertEquals(3, ocr.widths.size());
    }

    @Test
    void onlyPagesWithoutATextLayerAreSentToOcr() throws Exception {
        FakeOcr ocr = new FakeOcr(true);

        AiRagExtractedTextResponse result = extractor(ocr, 30).extract(pdfFile("mixed.pdf", "Typed page", null, "Another typed"));

        assertEquals(1, ocr.widths.size(), "the two typed pages must not be OCR'd");
        assertEquals("Typed page\fOCR 1\fAnother typed", result.text());
    }

    @Test
    void scannedPdfWithoutOcrIsReportedButMixedPdfStillWorks() throws Exception {
        AiRagFileTextExtractor withoutOcr = extractor(new FakeOcr(false), 30);

        assertEquals("RAG OCR is not available",
                assertThrows(IllegalArgumentException.class, () -> withoutOcr.extract(pdfFile("scan.pdf", null, null))).getMessage());
        assertEquals("Typed page", withoutOcr.extract(pdfFile("mixed.pdf", "Typed page", null)).text().strip());
    }

    @Test
    void refusesFilesThatNeedOcrOnTooManyPages() throws Exception {
        FakeOcr ocr = new FakeOcr(true);

        IllegalArgumentException error = assertThrows(IllegalArgumentException.class,
                () -> extractor(ocr, 2).extract(pdfFile("long-scan.pdf", null, null, null)));

        assertEquals("RAG file needs OCR on too many pages", error.getMessage());
        assertTrue(ocr.widths.isEmpty(), "nothing may be recognized when the file is refused up front");
    }

    @Test
    void imagesAreRecognizedAndInvalidImagesRejected() throws Exception {
        FakeOcr ocr = new FakeOcr(true);
        AiRagFileTextExtractor extractor = extractor(ocr, 30);

        AiRagExtractedTextResponse result = extractor.extract(new MockMultipartFile("file", "anh.png", null, png(120, 80)));

        assertEquals("IMAGE", result.format());
        assertEquals("OCR 1", result.text());
        assertEquals("RAG file content does not match its type", assertThrows(IllegalArgumentException.class,
                () -> extractor.extract(new MockMultipartFile("file", "fake.png", null, "not a png".getBytes()))).getMessage());
        assertEquals("RAG OCR is not available", assertThrows(IllegalArgumentException.class,
                () -> extractor(new FakeOcr(false), 30).extract(new MockMultipartFile("file", "anh.png", null, png(10, 10)))).getMessage());
    }

    @Test
    void onlyOneOcrJobRunsAtATime() throws Exception {
        CountDownLatch started = new CountDownLatch(1);
        CountDownLatch release = new CountDownLatch(1);
        AiRagOcrEngine blocking = new AiRagOcrEngine() {
            @Override public boolean available() { return true; }
            @Override public String recognize(BufferedImage image) {
                started.countDown();
                try { release.await(10, TimeUnit.SECONDS); } catch (InterruptedException ex) { Thread.currentThread().interrupt(); }
                return "done";
            }
        };
        AiRagFileTextExtractor extractor = extractor(blocking, 30);
        ExecutorService executor = Executors.newSingleThreadExecutor();
        try {
            Future<AiRagExtractedTextResponse> first = executor.submit(
                    () -> extractor.extract(new MockMultipartFile("file", "a.png", null, png(20, 20))));
            assertTrue(started.await(5, TimeUnit.SECONDS));

            IllegalStateException busy = assertThrows(IllegalStateException.class,
                    () -> extractor.extract(new MockMultipartFile("file", "b.png", null, png(20, 20))));

            assertEquals("RAG OCR is busy", busy.getMessage());
            release.countDown();
            assertEquals("done", first.get(10, TimeUnit.SECONDS).text());
        } finally {
            release.countDown();
            executor.shutdownNow();
        }
    }

    /** Runs only where Tesseract and English data are installed (set -Dapp.rag.ocr.tessdata-path=...). */
    @Test
    void realTesseractReadsAnImageWhenInstalled() throws Exception {
        String path = System.getProperty("app.rag.ocr.tessdata-path", System.getenv().getOrDefault("APP_RAG_OCR_TESSDATA_PATH", ""));
        TesseractAiRagOcrEngine engine = new TesseractAiRagOcrEngine(path, "eng");
        assumeTrue(engine.available(), "Tesseract/tessdata not available here");
        BufferedImage image = new BufferedImage(900, 200, BufferedImage.TYPE_BYTE_GRAY);
        Graphics2D g = image.createGraphics();
        g.setColor(Color.WHITE);
        g.fillRect(0, 0, 900, 200);
        g.setColor(Color.BLACK);
        g.setFont(new Font(Font.SANS_SERIF, Font.BOLD, 80));
        g.drawString("SAFETY RULES 2026", 30, 120);
        g.dispose();

        String text = engine.recognize(image).toUpperCase();

        assertTrue(text.contains("SAFETY") && text.contains("RULES"), text);
    }

    /** A PDF whose only content is a picture of text (a scan), read end to end with the real engine. */
    @Test
    void realTesseractReadsAScannedPdfWhenInstalled() throws Exception {
        String path = System.getProperty("app.rag.ocr.tessdata-path", System.getenv().getOrDefault("APP_RAG_OCR_TESSDATA_PATH", ""));
        TesseractAiRagOcrEngine engine = new TesseractAiRagOcrEngine(path, "eng");
        assumeTrue(engine.available(), "Tesseract/tessdata not available here");
        BufferedImage picture = new BufferedImage(1400, 300, BufferedImage.TYPE_INT_RGB);
        Graphics2D g = picture.createGraphics();
        g.setColor(Color.WHITE);
        g.fillRect(0, 0, 1400, 300);
        g.setColor(Color.BLACK);
        g.setFont(new Font(Font.SANS_SERIF, Font.BOLD, 90));
        g.drawString("LABORATORY SAFETY", 40, 180);
        g.dispose();
        byte[] pdf;
        try (PDDocument document = new PDDocument(); ByteArrayOutputStream out = new ByteArrayOutputStream()) {
            PDPage page = new PDPage();
            document.addPage(page);
            org.apache.pdfbox.pdmodel.graphics.image.PDImageXObject image =
                    org.apache.pdfbox.pdmodel.graphics.image.LosslessFactory.createFromImage(document, picture);
            try (PDPageContentStream content = new PDPageContentStream(document, page)) {
                content.drawImage(image, 20, 450, 560, 120);
            }
            document.save(out);
            pdf = out.toByteArray();
        }

        AiRagExtractedTextResponse result = new AiRagFileTextExtractor(engine, 30, 250, 240)
                .extract(new MockMultipartFile("file", "scan.pdf", null, pdf));

        assertTrue(result.text().toUpperCase().contains("SAFETY"), result.text());
    }

    private static AiRagFileTextExtractor extractor(AiRagOcrEngine engine, int maxOcrPages) {
        return new AiRagFileTextExtractor(engine, maxOcrPages, 100, 240);
    }

    private static byte[] png(int width, int height) throws Exception {
        ByteArrayOutputStream out = new ByteArrayOutputStream();
        ImageIO.write(new BufferedImage(width, height, BufferedImage.TYPE_INT_RGB), "png", out);
        return out.toByteArray();
    }

    /** A null page text means a page with no text layer, like a scan. */
    private static MockMultipartFile pdfFile(String name, String... pageTexts) throws Exception {
        try (PDDocument document = new PDDocument(); ByteArrayOutputStream out = new ByteArrayOutputStream()) {
            PDType1Font font = new PDType1Font(Standard14Fonts.FontName.HELVETICA);
            for (String text : pageTexts) {
                PDPage page = new PDPage();
                document.addPage(page);
                if (text != null) {
                    try (PDPageContentStream content = new PDPageContentStream(document, page)) {
                        content.beginText();
                        content.setFont(font, 12);
                        content.newLineAtOffset(72, 700);
                        content.showText(text);
                        content.endText();
                    }
                }
            }
            document.save(out);
            return new MockMultipartFile("file", name, null, out.toByteArray());
        }
    }
}
