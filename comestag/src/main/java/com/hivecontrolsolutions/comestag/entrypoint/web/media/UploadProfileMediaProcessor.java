package com.hivecontrolsolutions.comestag.entrypoint.web.media;

import com.hivecontrolsolutions.comestag.base.stereotype.CurrentUserId;
import com.hivecontrolsolutions.comestag.base.stereotype.Processor;
import com.hivecontrolsolutions.comestag.core.application.entity.input.UploadMediaInput;
import com.hivecontrolsolutions.comestag.core.application.usecase.media.UploadMediaUseCase;
import io.swagger.v3.oas.annotations.Operation;
import lombok.RequiredArgsConstructor;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.http.MediaType;
import org.springframework.http.ResponseEntity;
import org.springframework.security.access.prepost.PreAuthorize;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.multipart.MultipartFile;

import java.util.Set;
import java.util.UUID;

import static com.hivecontrolsolutions.comestag.entrypoint.util.FileValidator.validateImage;
import static org.springframework.http.MediaType.IMAGE_JPEG_VALUE;
import static org.springframework.http.MediaType.IMAGE_PNG_VALUE;

@Processor
@RequiredArgsConstructor
@RequestMapping("/v1/media/profile")
public class UploadProfileMediaProcessor {

    @Value("${media.dire.profile}")
    private String profileDire;
    private static final long MAX_FILE_SIZE = 5 * 1024 * 1024;
    private static final Set<String> ALLOWED_TYPES = Set.of(
            IMAGE_JPEG_VALUE,
            IMAGE_PNG_VALUE,
            "image/webp"
    );
    private final UploadMediaUseCase useCase;

    @PreAuthorize(
            "(hasRole('CONSUMER') and hasAuthority('Profile_ACTIVE')) " +
                    "or (hasRole('ORG') and (hasAuthority('Profile_ACTIVE') or hasAuthority('Profile_PENDING')))"
    )
    @PostMapping(value = "/image", consumes = MediaType.MULTIPART_FORM_DATA_VALUE)
    @Operation(summary = "Upload profile image",
            description = """
                    Use this endpoint to upload profile image.
                    """)
    public ResponseEntity<?> uploadProfileImage(@RequestParam("file") MultipartFile multipartFile,
                                                @CurrentUserId UUID userId) {

        validateImage(multipartFile, MAX_FILE_SIZE, ALLOWED_TYPES);
        return ResponseEntity
                .ok()
                .body(useCase.execute(new UploadMediaInput(multipartFile, userId, profileDire)));
    }

    @PreAuthorize(
            "(hasRole('CONSUMER') and hasAuthority('Profile_ACTIVE')) " +
                    "or (hasRole('ORG') and (hasAuthority('Profile_ACTIVE') or hasAuthority('Profile_PENDING')))"
    )
    @PostMapping(value = "/cover", consumes = MediaType.MULTIPART_FORM_DATA_VALUE)
    @Operation(summary = "Upload profile cover",
            description = """
                    Use this endpoint to upload profile cover.
                    """)
    public ResponseEntity<?> uploadProfileCover(@RequestParam("file") MultipartFile multipartFile,
                                                @CurrentUserId UUID userId) {

        validateImage(multipartFile, MAX_FILE_SIZE, ALLOWED_TYPES);
        return ResponseEntity
                .ok()
                .body(useCase.execute(new UploadMediaInput(multipartFile, userId, profileDire)));
    }
}
