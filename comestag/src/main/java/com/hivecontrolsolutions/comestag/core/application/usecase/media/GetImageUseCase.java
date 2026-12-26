package com.hivecontrolsolutions.comestag.core.application.usecase.media;

import com.hivecontrolsolutions.comestag.base.core.error.entity.enums.InternalStatusError;
import com.hivecontrolsolutions.comestag.base.core.error.exception.BusinessException;
import com.hivecontrolsolutions.comestag.base.core.usecase.Usecase;
import com.hivecontrolsolutions.comestag.base.stereotype.UseCase;
import com.hivecontrolsolutions.comestag.core.application.entity.ViewImageOutput;
import com.hivecontrolsolutions.comestag.core.application.entity.input.GetImageInput;
import com.hivecontrolsolutions.comestag.core.domain.model.enums.MediaStatus;
import com.hivecontrolsolutions.comestag.core.domain.model.enums.MediaType;
import com.hivecontrolsolutions.comestag.core.domain.port.FileStoragePort;
import com.hivecontrolsolutions.comestag.core.domain.port.MediaPort;
import lombok.RequiredArgsConstructor;

@UseCase
@RequiredArgsConstructor
public class GetImageUseCase implements Usecase<GetImageInput, ViewImageOutput> {

    private final MediaPort mediaPort;
    private final FileStoragePort storagePort;

    @Override
    public ViewImageOutput execute(GetImageInput input) {
        var media = mediaPort.getById(input.imageId());

        boolean ownerPreview = MediaStatus.UNLINKED.equals(media.getStatus())
                && input.userId() != null && input.userId().equals(media.getOwnerAccountId());
        if (!MediaStatus.LINKED.equals(media.getStatus()) && !ownerPreview) {
            throw new BusinessException(InternalStatusError.MEDIA_NOT_EXIST);
        }
        try {
            var resource = storagePort.getImage(media.getUri());
            return new ViewImageOutput(MediaType.detectContentType(media.getUri()), resource);
        } catch (Exception e) {
            throw new BusinessException(InternalStatusError.RESOURCE_NOT_EXIST);
        }
    }
}
