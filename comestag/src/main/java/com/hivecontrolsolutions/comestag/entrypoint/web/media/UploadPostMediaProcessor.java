package com.hivecontrolsolutions.comestag.entrypoint.web.media;


import com.hivecontrolsolutions.comestag.base.stereotype.CurrentUserId;
import com.hivecontrolsolutions.comestag.base.stereotype.Processor;
import com.hivecontrolsolutions.comestag.core.application.entity.input.UploadMultipleMediaInput;
import com.hivecontrolsolutions.comestag.core.application.usecase.media.UploadMultipleMediaUseCase;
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

@Processor
@RequiredArgsConstructor
@RequestMapping("/v1/media/post")
public class UploadPostMediaProcessor {

    @Value("${media.dire.post}")
    private String postDire;

    private final UploadMultipleMediaUseCase uploadMultipleMediaUseCase;

    @PostMapping
    @PreAuthorize("hasRole('ORG') and hasAuthority('Profile_ACTIVE')")
    ResponseEntity<List<UUID>> uploadPostMedias(@CurrentUserId UUID currentUserId,
                                                @RequestPart("files") @Size(min = 1, max = 10) List<MultipartFile> files) {
        var mediaIds = uploadMultipleMediaUseCase.execute(
                new UploadMultipleMediaInput(currentUserId, files, postDire)
        );
        return ResponseEntity.ok(mediaIds);
    }
}
