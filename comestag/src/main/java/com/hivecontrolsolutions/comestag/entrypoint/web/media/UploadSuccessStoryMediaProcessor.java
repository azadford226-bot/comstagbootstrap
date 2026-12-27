package com.hivecontrolsolutions.comestag.entrypoint.web.media;

import com.hivecontrolsolutions.comestag.base.stereotype.CurrentUserId;
import com.hivecontrolsolutions.comestag.base.stereotype.Processor;
import com.hivecontrolsolutions.comestag.core.application.entity.input.UploadMultipleMediaInput;
import com.hivecontrolsolutions.comestag.core.application.usecase.media.UploadMultipleMediaUseCase;
import io.swagger.v3.oas.annotations.Operation;
import jakarta.validation.constraints.Size;
import lombok.RequiredArgsConstructor;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.http.ResponseEntity;
import org.springframework.security.access.prepost.PreAuthorize;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RequestPart;
import org.springframework.web.multipart.MultipartFile;

import java.util.List;
import java.util.UUID;

import static org.springframework.http.MediaType.MULTIPART_FORM_DATA_VALUE;

@Processor
@RequiredArgsConstructor
@RequestMapping("/v1/media/success-story")
public class UploadSuccessStoryMediaProcessor {
    @Value("${media.dire.success-story}")
    private String successStoryDire;

    private final UploadMultipleMediaUseCase uploadMultipleMediaUseCase;

    @PreAuthorize("(hasRole('ORG') and (hasAuthority('Profile_ACTIVE') or hasAuthority('Profile_PENDING')))")
    @PostMapping(consumes = MULTIPART_FORM_DATA_VALUE)
    @Operation(summary = "Upload success story media",
            description = """
                    Use this endpoint to upload success story media.
                    Only for organizations.
                    """)
    public ResponseEntity<List<UUID>> uploadMultiple(@CurrentUserId UUID currentUserId,
                                                     @RequestPart("files") @Size(min = 1, max = 10) List<MultipartFile> files) {
        var mediaIds = uploadMultipleMediaUseCase.execute(
                new UploadMultipleMediaInput(currentUserId, files, successStoryDire)
        );
        return ResponseEntity.ok(mediaIds);
    }
}