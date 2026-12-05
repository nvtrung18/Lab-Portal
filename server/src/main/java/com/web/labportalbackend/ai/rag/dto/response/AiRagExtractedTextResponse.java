package com.web.labportalbackend.ai.rag.dto.response;

import io.swagger.v3.oas.annotations.media.Schema;

public record AiRagExtractedTextResponse(
        @Schema(description = "Original uploaded file name, without any directory part") String fileName,
        @Schema(description = "Detected file format: PDF, DOCX or TEXT") String format,
        @Schema(description = "Plain text extracted from the file; form-feed characters mark page breaks") String text,
        @Schema(description = "Number of characters in the extracted text") int characters) {
}
