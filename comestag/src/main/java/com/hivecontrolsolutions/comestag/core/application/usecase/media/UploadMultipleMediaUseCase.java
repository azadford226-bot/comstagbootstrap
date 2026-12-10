package com.hivecontrolsolutions.comestag.core.application.usecase.media;

import com.hivecontrolsolutions.comestag.base.core.error.exception.BusinessException;
import com.hivecontrolsolutions.comestag.base.core.usecase.Usecase;
import com.hivecontrolsolutions.comestag.base.stereotype.UseCase;
import com.hivecontrolsolutions.comestag.core.application.entity.input.UploadMultipleMediaInput;
import com.hivecontrolsolutions.comestag.core.domain.model.MediaDm;
import com.hivecontrolsolutions.comestag.core.domain.model.enums.MediaType;
import com.hivecontrolsolutions.comestag.core.domain.port.FileStoragePort;
import com.hivecontrolsolutions.comestag.core.domain.port.MediaPort;
import lombok.RequiredArgsConstructor;
import lombok.extern.slf4j.Slf4j;
import org.springframework.transaction.annotation.Transactional;

import java.io.IOException;
import java.util.ArrayList;
import java.util.List;
import java.util.UUID;

import static com.hivecontrolsolutions.comestag.base.core.error.entity.enums.InternalStatusError.MEDIA_COULD_NOT_UPLOAD;
import static com.hivecontrolsolutions.comestag.core.domain.model.enums.MediaStatus.UNLINKED;

@Slf4j
@UseCase
@RequiredArgsConstructor
public class UploadMultipleMediaUseCase implements Usecase<UploadMultipleMediaInput, List<UUID>> {

    private final MediaPort mediaPort;
    private final FileStoragePort fileStoragePort;

    @Transactional
    @Override
    public List<UUID> execute(UploadMultipleMediaInput input) {
        var resultIds = new ArrayList<UUID>();

        if (input.files() == null || input.files().isEmpty()) {
            throw new BusinessException(MEDIA_COULD_NOT_UPLOAD, "No files provided");
        }

        input.files().forEach(file -> {
            if (file == null || file.isEmpty()) {
                return; // skip empty / null
            }

            String persistentUri = null;
            MediaType mediaType = MediaType.fromFilename(file.getOriginalFilename());
            try {
                persistentUri = fileStoragePort.store(input.userId(), file, input.fileDir() + mediaType.getTypeDire());

                var media = MediaDm.builder()
                        .ownerAccountId(input.userId())
                        .uri(persistentUri)
                        .mediaType(mediaType)
                        .status(UNLINKED)
                        .build();

                UUID mediaId = mediaPort.save(media).getId();
                resultIds.add(mediaId);

            } catch (Exception e) {
                log.error("Error uploading media {}: {}",
                        file.getOriginalFilename(), e.getMessage(), e);

                // rollback filesystem for this file فقط
                if (persistentUri != null) {
                    safeDelete(persistentUri);
                }
            }
        });

        if (resultIds.isEmpty()) {
            throw new BusinessException(MEDIA_COULD_NOT_UPLOAD, "No files uploaded");
        }

        return resultIds;
    }

    private void safeDelete(String uri) {
        try {
            fileStoragePort.delete(uri);
        } catch (IOException ioEx) {
            log.error("Failed to delete file {} after error", uri, ioEx);
        }
    }
}