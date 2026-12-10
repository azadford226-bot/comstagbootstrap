package com.hivecontrolsolutions.comestag.infrastructure.client;

import com.hivecontrolsolutions.comestag.base.stereotype.Client;
import com.hivecontrolsolutions.comestag.core.domain.port.FileStoragePort;
import com.hivecontrolsolutions.comestag.infrastructure.config.SupabaseProperties;
import lombok.RequiredArgsConstructor;
import org.springframework.boot.autoconfigure.condition.ConditionalOnProperty;
import org.springframework.context.annotation.Profile;
import org.springframework.core.io.ByteArrayResource;
import org.springframework.core.io.Resource;
import org.springframework.http.HttpHeaders;
import org.springframework.http.MediaType;
import org.springframework.http.client.MultipartBodyBuilder;
import org.springframework.web.multipart.MultipartFile;
import org.springframework.web.reactive.function.BodyInserters;
import org.springframework.web.reactive.function.client.WebClient;
import org.springframework.web.util.UriBuilder;

import java.io.IOException;
import java.net.URI;
import java.util.Locale;
import java.util.UUID;

@Client
@RequiredArgsConstructor
@Profile({"stag", "prod"})
@ConditionalOnProperty(prefix = "storage", name = "provider", havingValue = "supabase", matchIfMissing = true)
public class SupabaseStorageClient implements FileStoragePort {

    private final SupabaseProperties supabaseProperties;

    private WebClient webClient() {
        return WebClient.builder()
                .baseUrl(supabaseProperties.url() + "/storage/v1")
                .codecs(configurer -> configurer.defaultCodecs().maxInMemorySize(10 * 1024 * 1024))
                .defaultHeader("apikey", supabaseProperties.serviceKey())
                .defaultHeader("Authorization", "Bearer " + supabaseProperties.serviceKey())
                .build();
    }

    @Override
    public String store(UUID ownerAccountId, MultipartFile file, String fileDire) throws IOException {
        String ext = guessExtension(file.getOriginalFilename());
        String filename = UUID.randomUUID() + (ext != null ? "." + ext : "");

        // path inside bucket: profile/image/<account-id>/<filename>
        String objectPath = fileDire + "/" + ownerAccountId + "/" + filename;

        MultipartBodyBuilder bodyBuilder = new MultipartBodyBuilder();
        bodyBuilder.part("file", file.getBytes())
                .filename(filename)
                .header(HttpHeaders.CONTENT_TYPE,
                        file.getContentType() != null
                                ? file.getContentType()
                                : MediaType.APPLICATION_OCTET_STREAM_VALUE);

        WebClient client = webClient();

        client.post()
                .uri(uriBuilder -> objectUri(uriBuilder, objectPath))
                .contentType(MediaType.MULTIPART_FORM_DATA)
                .body(BodyInserters.fromMultipartData(bodyBuilder.build()))
                .retrieve()
                .bodyToMono(String.class)
                .block();

        // Build public URL (for public bucket)
        String publicUrl = String.format(
                "%s/%s/%s",
                supabaseProperties.storage().publicBaseUrl(),
                supabaseProperties.storage().bucket(),
                objectPath
        );

        return objectPath;
    }

    @Override
    public void delete(String storedPath) throws IOException {
        if (storedPath == null || storedPath.isBlank()) {
            return;
        }

        String publicPrefix = String.format("%s/%s/",
                supabaseProperties.storage().publicBaseUrl(),
                supabaseProperties.storage().bucket());

        if (!storedPath.startsWith(publicPrefix)) {
            return;
        }

        String objectPath = storedPath.substring(publicPrefix.length());

        WebClient client = webClient();
        client.delete()
                .uri(uriBuilder -> objectUri(uriBuilder, objectPath))
                .retrieve()
                .bodyToMono(Void.class)
                .block();
    }

    @Override
    public Resource getImage(String objectPath) throws IOException {
        // objectPath: profile/image/<accountId>/<filename>.png

        WebClient client = webClient();

        byte[] bytes = client.get()
                .uri(uriBuilder -> objectUri(uriBuilder, objectPath))
                .retrieve()
                .bodyToMono(byte[].class)
                .block();

        return new ByteArrayResource(bytes);
    }

    /**
     * Builds /object/{bucket}/{a}/{b}/... encoding each segment separately; encoding the
     * whole object path as one variable would turn its folder separators into %2F.
     */
    private URI objectUri(UriBuilder uriBuilder, String objectPath) {
        String[] segments = objectPath.split("/");
        StringBuilder template = new StringBuilder("/object/{bucket}");
        Object[] values = new Object[segments.length + 1];
        values[0] = supabaseProperties.storage().bucket();
        for (int i = 0; i < segments.length; i++) {
            template.append("/{s").append(i).append('}');
            values[i + 1] = segments[i];
        }
        return uriBuilder.path(template.toString()).build(values);
    }

    private String guessExtension(String originalName) {
        if (originalName == null) return null;
        int idx = originalName.lastIndexOf('.');
        if (idx == -1) return null;
        String ext = originalName.substring(idx + 1).toLowerCase(Locale.ROOT);
        return ext.matches("[a-z0-9]{1,10}") ? ext : null;
    }
}
