package com.web.labportalbackend.ai.rag.service;

import java.awt.image.BufferedImage;
import java.nio.file.Files;
import java.nio.file.Path;
import net.sourceforge.tess4j.ITesseract;
import net.sourceforge.tess4j.Tesseract;
import net.sourceforge.tess4j.TesseractException;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.stereotype.Component;

/**
 * Tesseract-backed OCR. It stays disabled (so scanned files are reported as unreadable instead of failing) unless a
 * tessdata directory with every requested language is configured and the native library loads.
 */
@Component
public class TesseractAiRagOcrEngine implements AiRagOcrEngine {

    private static final Logger log = LoggerFactory.getLogger(TesseractAiRagOcrEngine.class);

    private final String tessdataPath;
    private final String language;
    private ITesseract tesseract;
    private Boolean available;

    public TesseractAiRagOcrEngine(
            @Value("${app.rag.ocr.tessdata-path:}") String tessdataPath,
            @Value("${app.rag.ocr.language:vie+eng}") String language) {
        this.tessdataPath = tessdataPath == null ? "" : tessdataPath.trim();
        this.language = language;
    }

    @Override
    public synchronized boolean available() {
        if (available == null) {
            available = initialize();
        }
        return available;
    }

    @Override
    public synchronized String recognize(BufferedImage image) {
        if (!available()) {
            throw new IllegalStateException("RAG OCR is not available");
        }
        try {
            String text = tesseract.doOCR(image);
            return text == null ? "" : text;
        } catch (TesseractException | RuntimeException ex) {
            throw new IllegalStateException("RAG OCR failed", ex);
        }
    }

    private boolean initialize() {
        if (tessdataPath.isEmpty()) {
            log.info("RAG OCR is disabled: app.rag.ocr.tessdata-path is not set");
            return false;
        }
        Path directory = Path.of(tessdataPath);
        for (String lang : language.split("\\+")) {
            if (!Files.isRegularFile(directory.resolve(lang + ".traineddata"))) {
                log.warn("RAG OCR is disabled: language data '{}' was not found in {}", lang, directory);
                return false;
            }
        }
        try {
            Tesseract engine = new Tesseract();
            engine.setDatapath(directory.toString());
            engine.setLanguage(language);
            // Confirms the native library loads before the first real file arrives.
            engine.doOCR(new BufferedImage(16, 16, BufferedImage.TYPE_BYTE_GRAY));
            this.tesseract = engine;
            log.info("RAG OCR is enabled with languages {}", language);
            return true;
        } catch (TesseractException | RuntimeException | LinkageError ex) {
            log.warn("RAG OCR is disabled: Tesseract could not start ({})", ex.toString());
            return false;
        }
    }
}
