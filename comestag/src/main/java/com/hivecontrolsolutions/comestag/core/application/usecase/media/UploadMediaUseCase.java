package com.hivecontrolsolutions.comestag.core.application.usecase.media;

import com.hivecontrolsolutions.comestag.base.core.error.exception.BusinessException;
import com.hivecontrolsolutions.comestag.base.core.usecase.Usecase;
import com.hivecontrolsolutions.comestag.base.stereotype.UseCase;
import com.hivecontrolsolutions.comestag.core.application.entity.input.UploadMediaInput;
import com.hivecontrolsolutions.comestag.core.domain.model.MediaDm;
import com.hivecontrolsolutions.comestag.core.domain.model.enums.MediaType;
import com.hivecontrolsolutions.comestag.core.domain.port.FileStoragePort;
import com.hivecontrolsolutions.comestag.core.domain.port.MediaPort;
import lombok.RequiredArgsConstructor;
import lombok.extern.slf4j.Slf4j;
import org.springframework.transaction.annotation.Transactional;

import java.io.IOException;
import java.util.UUID;

import static com.hivecontrolsolutions.comestag.base.core.error.entity.enums.InternalStatusError.MEDIA_COULD_NOT_UPLOAD;
import static com.hivecontrolsolutions.comestag.core.domain.model.enums.MediaStatus.UNLINKED;

@Slf4j
@RequiredArgsConstructor
@UseCase
public class UploadMediaUseCase implements Usecase<UploadMediaInput, UUID> {

    private final MediaPort mediaPort;
    private final FileStoragePort fileStoragePort;

    @Transactional
    @Override
    public UUID execute(UploadMediaInput input) {
        UUID savedMediaId = null;
        String persistentUri = null;

        try {
            MediaType mediaType = MediaType.fromFilename(input.file().getOriginalFilename());
            persistentUri = fileStoragePort.store(input.userId(), input.file(), input.fileDir() + mediaType.getTypeDire());
            var media = MediaDm.builder()
                    .ownerAccountId(input.userId())
                    .uri(persistentUri)
                    .mediaType(mediaType)
                    .status(UNLINKED)
                    .build();
            savedMediaId = mediaPort.save(media).getId();
        } catch (BusinessException e) {
            if (persistentUri != null)
                safeDelete(persistentUri);
            throw e;
        } catch (Exception e) {
            // Storage/provider details belong in logs, not in the user-facing error.
            log.error("Media upload failed for account {}", input.userId(), e);
            if (persistentUri != null)
                safeDelete(persistentUri);
            throw new BusinessException(MEDIA_COULD_NOT_UPLOAD);
        }

        return savedMediaId;
    }

    private void safeDelete(String uri) {
        try {
            fileStoragePort.delete(uri);
        } catch (IOException ioEx) {
            log.error("Failed to delete file {} after error", uri, ioEx);
        }
    }
}
