package com.hivecontrolsolutions.comestag.core.application.entity.input;

import java.util.UUID;

public record GetImageInput(UUID imageId, UUID userId) {
}
