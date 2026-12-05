package com.web.labportalbackend.ai.rag.controller;

import com.web.labportalbackend.ai.rag.dto.request.AiRagDocumentIngestRequest;
import com.web.labportalbackend.ai.rag.dto.response.AiRagDocumentResponse;
import com.web.labportalbackend.ai.rag.dto.response.AiRagExtractedTextResponse;
import com.web.labportalbackend.ai.rag.service.AiRagFileTextExtractor;
import com.web.labportalbackend.ai.rag.service.AiRagIngestionService;
import com.web.labportalbackend.common.dto.Response;
import jakarta.validation.Valid;
import lombok.RequiredArgsConstructor;
import org.springframework.http.HttpStatus;
import org.springframework.http.MediaType;
import org.springframework.http.ResponseEntity;
import org.springframework.security.access.prepost.PreAuthorize;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.PutMapping;
import org.springframework.web.bind.annotation.DeleteMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.RestController;
import org.springframework.web.multipart.MultipartFile;

@RestController
@RequestMapping("/ai/rag/documents")
@RequiredArgsConstructor
public class AiRagDocumentController {

    private final AiRagIngestionService ingestionService;
    private final AiRagFileTextExtractor fileTextExtractor;

    /** Extracts text from an uploaded PDF/DOCX/text file so it can be reviewed before ingestion. Stores nothing. */
    @PostMapping(value = "/extract", consumes = MediaType.MULTIPART_FORM_DATA_VALUE)
    @PreAuthorize("hasAnyRole('ADMIN','LAB_HEAD','FACILITY_MANAGER','PROJECT_APPROVER','LAB_MANAGER','PROJECT_LEAD','STUDENT')")
    public ResponseEntity<Response<AiRagExtractedTextResponse>> extract(@RequestParam("file") MultipartFile file) {
        return ResponseEntity.ok(Response.ok("RAG file text extracted successfully", fileTextExtractor.extract(file)));
    }

    @PostMapping
    @PreAuthorize("hasAnyRole('ADMIN','LAB_HEAD','FACILITY_MANAGER','PROJECT_APPROVER','LAB_MANAGER','PROJECT_LEAD','STUDENT')")
    public ResponseEntity<Response<AiRagDocumentResponse>> ingest(
            @Valid @RequestBody AiRagDocumentIngestRequest request) {
        return ResponseEntity.status(HttpStatus.CREATED)
                .body(Response.ok("RAG document ingested successfully", ingestionService.ingest(request)));
    }

    @PutMapping("/{documentId}")
    @PreAuthorize("hasAnyRole('ADMIN','LAB_HEAD','FACILITY_MANAGER','PROJECT_APPROVER','LAB_MANAGER','PROJECT_LEAD','STUDENT')")
    public ResponseEntity<Response<AiRagDocumentResponse>> reindex(
            @PathVariable Long documentId,
            @Valid @RequestBody AiRagDocumentIngestRequest request) {
        return ResponseEntity.ok(Response.ok("RAG document reindexed successfully",
                ingestionService.reindex(documentId, request)));
    }

    @DeleteMapping("/{documentId}")
    @PreAuthorize("hasAnyRole('ADMIN','LAB_HEAD','FACILITY_MANAGER','PROJECT_APPROVER','LAB_MANAGER','PROJECT_LEAD','STUDENT')")
    public ResponseEntity<Response<Void>> revoke(@PathVariable Long documentId) {
        ingestionService.revoke(documentId);
        return ResponseEntity.ok(Response.ok("RAG document revoked successfully"));
    }
}
