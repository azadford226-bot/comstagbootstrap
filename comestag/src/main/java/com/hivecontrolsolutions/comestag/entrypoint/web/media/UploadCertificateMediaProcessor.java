package com.hivecontrolsolutions.comestag.entrypoint.web.media;

import com.hivecontrolsolutions.comestag.base.stereotype.CurrentUserId;
import com.hivecontrolsolutions.comestag.base.stereotype.Processor;
import com.hivecontrolsolutions.comestag.core.application.entity.input.UploadMediaInput;
import com.hivecontrolsolutions.comestag.core.application.usecase.media.UploadMediaUseCase;
import io.swagger.v3.oas.annotations.Operation;
import lombok.RequiredArgsConstructor;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.http.ResponseEntity;
import org.springframework.security.access.prepost.PreAuthorize;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.multipart.MultipartFile;

import java.util.Set;
import java.util.UUID;

import static com.hivecontrolsolutions.comestag.entrypoint.util.FileValidator.validateImage;
import static org.springframework.http.MediaType.*;

@Processor
@RequiredArgsConstructor
@RequestMapping("/v1/media/certificate")
public class UploadCertificateMediaProcessor {
    @Value("${media.dire.certificate}")
    private String certificateDire;
    private static final long MAX_FILE_SIZE = 5 * 1024 * 1024;
    private static final Set<String> ALLOWED_TYPES = Set.of(
            IMAGE_JPEG_VALUE,
            IMAGE_PNG_VALUE,
            "image/webp"
    );

    private final UploadMediaUseCase uploadMediaUseCase;

    @PreAuthorize("(hasRole('ORG') and (hasAuthority('Profile_ACTIVE') or hasAuthority('Profile_PENDING')))")
    @PostMapping(consumes = MULTIPART_FORM_DATA_VALUE)
    @Operation(summary = "Upload certificate media",
            description = """
                    Use this endpoint to upload certificate media.
                    Only for organizations
                    """)
    public ResponseEntity<UUID> uploadMultiple(@CurrentUserId UUID currentUserId,
                                               @RequestParam("file") MultipartFile multipartFile) {
        validateImage(multipartFile, MAX_FILE_SIZE, ALLOWED_TYPES);
        return ResponseEntity
                .ok()
                .body(uploadMediaUseCase.execute(new UploadMediaInput(multipartFile, currentUserId, certificateDire)));
    }
}