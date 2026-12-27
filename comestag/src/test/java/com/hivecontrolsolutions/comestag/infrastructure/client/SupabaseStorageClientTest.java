package com.hivecontrolsolutions.comestag.infrastructure.client;

import com.hivecontrolsolutions.comestag.infrastructure.config.SupabaseProperties;
import com.sun.net.httpserver.HttpServer;
import org.junit.jupiter.api.Test;

import java.net.InetSocketAddress;
import java.util.Arrays;

import static org.assertj.core.api.Assertions.assertThat;

class SupabaseStorageClientTest {

    @Test
    void storesObjectsUnderSlashSeparatedPaths() throws Exception {
        var requestedPath = new java.util.concurrent.atomic.AtomicReference<String>();
        HttpServer server = HttpServer.create(new InetSocketAddress("127.0.0.1", 0), 0);
        server.createContext("/", exchange -> {
            requestedPath.set(exchange.getRequestURI().getRawPath());
            exchange.getRequestBody().readAllBytes();
            byte[] ok = "{}".getBytes();
            exchange.sendResponseHeaders(200, ok.length);
            try (var body = exchange.getResponseBody()) {
                body.write(ok);
            }
        });
        server.start();
        try {
            String url = "http://127.0.0.1:" + server.getAddress().getPort();
            var client = new SupabaseStorageClient(new SupabaseProperties(
                    url, "test-key", new SupabaseProperties.Storage("media", url)));
            var owner = java.util.UUID.randomUUID();
            var file = new org.springframework.mock.web.MockMultipartFile(
                    "file", "avatar.png", "image/png", new byte[]{1, 2, 3});

            String stored = client.store(owner, file, "profile");

            assertThat(stored).startsWith("profile/" + owner + "/").endsWith(".png");
            assertThat(requestedPath.get()).isEqualTo("/storage/v1/object/media/" + stored);
        } finally {
            server.stop(0);
        }
    }

    @Test
    void readsImagesLargerThanTheDefaultWebClientBuffer() throws Exception {
        byte[] image = new byte[300 * 1024];
        Arrays.fill(image, (byte) 42);
        HttpServer server = HttpServer.create(new InetSocketAddress("127.0.0.1", 0), 0);
        server.createContext("/", exchange -> {
            exchange.sendResponseHeaders(200, image.length);
            try (var body = exchange.getResponseBody()) {
                body.write(image);
            }
        });
        server.start();
        try {
            String url = "http://127.0.0.1:" + server.getAddress().getPort();
            var client = new SupabaseStorageClient(new SupabaseProperties(
                    url, "test-key", new SupabaseProperties.Storage("media", url)));
            assertThat(client.getImage("profile/image/test.png").getContentAsByteArray()).isEqualTo(image);
        } finally {
            server.stop(0);
        }
    }
}
