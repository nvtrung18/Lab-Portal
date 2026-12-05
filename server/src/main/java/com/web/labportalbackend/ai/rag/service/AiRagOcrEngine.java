package com.web.labportalbackend.ai.rag.service;

import java.awt.image.BufferedImage;

/**
 * Optical character recognition used when a PDF page or an image has no text layer. Implementations must be safe to
 * call from several threads, but callers are expected to run one recognition job at a time.
 */
public interface AiRagOcrEngine {

    /** Whether recognition can run in this deployment (engine installed, language data present). */
    boolean available();

    /** Recognizes the text in one page image. Never returns null. */
    String recognize(BufferedImage image);
}
