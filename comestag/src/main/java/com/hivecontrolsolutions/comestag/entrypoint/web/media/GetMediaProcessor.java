package com.hivecontrolsolutions.comestag.entrypoint.web.media;

import com.hivecontrolsolutions.comestag.base.stereotype.CurrentUserId;
import com.hivecontrolsolutions.comestag.base.stereotype.Processor;
import com.hivecontrolsolutions.comestag.core.application.entity.input.GetImageInput;
import com.hivecontrolsolutions.comestag.core.application.usecase.media.GetImageUseCase;
import io.swagger.v3.oas.annotations.Operation;
import lombok.RequiredArgsConstructor;
import org.springframework.core.io.Resource;
import org.springframework.http.HttpHeaders;
import org.springframework.http.MediaType;
import org.springframework.http.ResponseEntity;
import org.springframework.security.access.prepost.PreAuthorize;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.RequestMapping;

import java.util.UUID;

@Processor
@RequiredArgsConstructor
@RequestMapping("/v1/media")
public class GetMediaProcessor {

    private final GetImageUseCase useCase;

    @PreAuthorize(
            "(hasRole('CONSUMER') and hasAuthority('Profile_ACTIVE')) " +
                    "or (hasRole('ORG') and (hasAuthority('Profile_ACTIVE') or hasAuthority('Profile_PENDING')))"
    )
    @GetMapping(value = "/{imageId}")
    @Operation(summary = "Get profile media",
            description = """
                    Use this endpoint to get single media.
                    """)
    public ResponseEntity<Resource> getProfileMedia(@PathVariable UUID imageId, @CurrentUserId UUID userId) {
        var viewImageOutput = useCase.execute(new GetImageInput(imageId, userId));

        return ResponseEntity.ok()
                .header(HttpHeaders.CONTENT_DISPOSITION,
                        "inline; filename=\"" + viewImageOutput.image().getFilename() + "\"")
                .contentType(MediaType.parseMediaType(viewImageOutput.contentType()))
                .body(viewImageOutput.image());
    }

}
