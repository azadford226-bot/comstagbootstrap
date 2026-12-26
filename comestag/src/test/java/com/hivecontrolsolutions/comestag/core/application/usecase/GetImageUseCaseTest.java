package com.hivecontrolsolutions.comestag.core.application.usecase;

import com.hivecontrolsolutions.comestag.base.core.error.exception.BusinessException;
import com.hivecontrolsolutions.comestag.core.application.entity.input.GetImageInput;
import com.hivecontrolsolutions.comestag.core.application.usecase.media.GetImageUseCase;
import com.hivecontrolsolutions.comestag.core.domain.model.MediaDm;
import com.hivecontrolsolutions.comestag.core.domain.model.enums.MediaStatus;
import com.hivecontrolsolutions.comestag.core.domain.port.FileStoragePort;
import com.hivecontrolsolutions.comestag.core.domain.port.MediaPort;
import org.junit.jupiter.api.Test;
import org.springframework.core.io.ByteArrayResource;

import java.util.UUID;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;
import static org.mockito.Mockito.*;

class GetImageUseCaseTest {

    @Test
    void ownerCanPreviewUnlinkedImageButOtherUsersCannot() throws Exception {
        MediaPort mediaPort = mock(MediaPort.class);
        FileStoragePort storage = mock(FileStoragePort.class);
        UUID imageId = UUID.randomUUID();
        UUID ownerId = UUID.randomUUID();
        when(mediaPort.getById(imageId)).thenReturn(MediaDm.builder()
                .ownerAccountId(ownerId).status(MediaStatus.UNLINKED).uri("image.png").build());
        var image = new ByteArrayResource(new byte[]{1, 2, 3});
        when(storage.getImage("image.png")).thenReturn(image);
        var useCase = new GetImageUseCase(mediaPort, storage);

        assertThat(useCase.execute(new GetImageInput(imageId, ownerId)).image()).isSameAs(image);
        assertThatThrownBy(() -> useCase.execute(new GetImageInput(imageId, UUID.randomUUID())))
                .isInstanceOf(BusinessException.class);
        assertThatThrownBy(() -> useCase.execute(new GetImageInput(imageId, null)))
                .isInstanceOf(BusinessException.class);
        verify(storage, times(1)).getImage("image.png");
    }

    @Test
    void deletedImagesCannotBePreviewedByOwner() {
        MediaPort mediaPort = mock(MediaPort.class);
        FileStoragePort storage = mock(FileStoragePort.class);
        UUID imageId = UUID.randomUUID();
        UUID ownerId = UUID.randomUUID();
        when(mediaPort.getById(imageId)).thenReturn(MediaDm.builder()
                .ownerAccountId(ownerId).status(MediaStatus.DELETED).build());

        assertThatThrownBy(() -> new GetImageUseCase(mediaPort, storage)
                .execute(new GetImageInput(imageId, ownerId))).isInstanceOf(BusinessException.class);
        verifyNoInteractions(storage);
    }
}
