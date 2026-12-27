package com.hivecontrolsolutions.comestag.infrastructure.client;

import com.hivecontrolsolutions.comestag.base.stereotype.Client;
import com.hivecontrolsolutions.comestag.core.domain.port.FileStoragePort;
import com.hivecontrolsolutions.comestag.infrastructure.config.SupabaseProperties;
import lombok.RequiredArgsConstructor;
import lombok.extern.slf4j.Slf4j;
import org.springframework.boot.autoconfigure.condition.ConditionalOnProperty;
import org.springframework.boot.context.event.ApplicationReadyEvent;
import org.springframework.context.annotation.Profile;
import org.springframework.context.event.EventListener;
import org.springframework.core.io.ByteArrayResource;
import org.springframework.core.io.Resource;
import org.springframework.http.HttpHeaders;
import org.springframework.http.MediaType;
import org.springframework.http.client.MultipartBodyBuilder;
import org.springframework.web.multipart.MultipartFile;
import org.springframework.web.reactive.function.BodyInserters;
import org.springframework.web.reactive.function.client.WebClient;
import org.springframework.web.reactive.function.client.WebClientRequestException;
import org.springframework.web.reactive.function.client.WebClientResponseException;
import org.springframework.web.util.UriBuilder;

import java.io.IOException;
import java.net.URI;
import java.time.Duration;
import java.util.Locale;
import java.util.UUID;

@Slf4j
@Client
@RequiredArgsConstructor
@Profile({"stag", "prod"})
@ConditionalOnProperty(prefix = "storage", name = "provider", havingValue = "supabase", matchIfMissing = true)
public class SupabaseStorageClient implements FileStoragePort {

    private final SupabaseProperties supabaseProperties;

    private WebClient webClient() {
        String key = serviceKey();
        return WebClient.builder()
                .baseUrl(storageApiBase(supabaseProperties.url()))
                .codecs(configurer -> configurer.defaultCodecs().maxInMemorySize(10 * 1024 * 1024))
                .defaultHeader("apikey", key)
                .defaultHeader("Authorization", "Bearer " + key)
                .build();
    }

    // Keys pasted into a dashboard often carry a trailing newline, which is not a legal header value.
    private String serviceKey() {
        return supabaseProperties.serviceKey() == null ? "" : supabaseProperties.serviceKey().trim();
    }

    /** Accepts the project URL with common copy-paste extras (trailing slash, /rest/v1, /storage/v1). */
    static String storageApiBase(String projectUrl) {
        String url = projectUrl == null ? "" : projectUrl.trim();
        while (url.endsWith("/")) {
            url = url.substring(0, url.length() - 1);
        }
        for (String suffix : new String[]{"/storage/v1", "/rest/v1"}) {
            if (url.endsWith(suffix)) {
                url = url.substring(0, url.length() - suffix.length());
            }
        }
        return url + "/storage/v1";
    }

    /** Logs at startup whether the configured bucket is reachable, so misconfiguration shows in the deploy log. */
    @EventListener(ApplicationReadyEvent.class)
    public void logBucketStatus() {
        String bucket = supabaseProperties.storage().bucket();
        try {
            webClient().get()
                    .uri(uriBuilder -> uriBuilder.path("/bucket/{bucket}").build(bucket))
                    .retrieve()
                    .bodyToMono(String.class)
                    .block(Duration.ofSeconds(15));
            log.info("✅ Supabase storage reachable: bucket '{}' found.", bucket);
        } catch (Exception e) {
            log.error("❌ Supabase storage check failed for bucket '{}': {}. Media uploads will fail. "
                            + "Check SUPABASE_URL, SUPABASE_SERVICE_KEY (secret/service_role key) and SUPABASE_STORAGE_BUCKET.",
                    bucket, describe(e));
        }
    }

    private static String describe(Throwable e) {
        if (e instanceof WebClientResponseException r) {
            return "HTTP " + r.getStatusCode().value() + " " + r.getResponseBodyAsString();
        }
        if (e instanceof WebClientRequestException r) {
            return "could not reach " + r.getUri().getHost() + " (" + r.getMostSpecificCause().getMessage() + ")";
        }
        return e.getClass().getSimpleName() + ": " + e.getMessage();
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

        try {
            webClient().post()
                    .uri(uriBuilder -> objectUri(uriBuilder, objectPath))
                    .contentType(MediaType.MULTIPART_FORM_DATA)
                    .body(BodyInserters.fromMultipartData(bodyBuilder.build()))
                    .retrieve()
                    .bodyToMono(String.class)
                    .block();
        } catch (WebClientResponseException | WebClientRequestException e) {
            throw new IOException("Supabase upload to bucket '" + supabaseProperties.storage().bucket()
                    + "' failed: " + describe(e), e);
        }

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
