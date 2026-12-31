package com.triptrove.manager.infra.logging;

import tools.jackson.databind.json.JsonMapper;

import java.io.IOException;
import java.nio.ByteBuffer;
import java.nio.channels.FileChannel;
import java.nio.charset.StandardCharsets;
import java.nio.file.Files;
import java.nio.file.Path;
import java.util.Map;

import static java.nio.file.StandardCopyOption.REPLACE_EXISTING;
import static java.nio.file.StandardOpenOption.CREATE;
import static java.nio.file.StandardOpenOption.WRITE;

final class RequestEventFile {
    private static final String FILE_NAME = "requests.ndjson";
    private static final long FILE_LIMIT = 10 * 1024 * 1024;
    private static final int ARCHIVES = 3;

    private final String directory;
    private final JsonMapper json = JsonMapper.builder().build();

    RequestEventFile(String directory) {
        this.directory = directory;
    }

    void append(Map<String, Object> row) throws IOException {
        byte[] line = (json.writeValueAsString(row) + "\n").getBytes(StandardCharsets.UTF_8);
        Path parent = Path.of(directory);
        Files.createDirectories(parent);
        Path active = parent.resolve(FILE_NAME);
        if (Files.exists(active) && Files.size(active) + line.length > FILE_LIMIT) {
            for (int index = ARCHIVES - 1; index >= 1; index--) {
                Path archive = parent.resolve(FILE_NAME + "." + index);
                if (Files.exists(archive)) {
                    Files.move(archive, parent.resolve(FILE_NAME + "." + (index + 1)), REPLACE_EXISTING);
                }
            }
            Files.move(active, parent.resolve(FILE_NAME + ".1"), REPLACE_EXISTING);
        }
        try (FileChannel file = FileChannel.open(active, CREATE, WRITE)) {
            long start = file.size();
            file.position(start);
            try {
                var bytes = ByteBuffer.wrap(line);
                while (bytes.hasRemaining()) {
                    file.write(bytes);
                }
            } catch (IOException incompleteWrite) {
                file.truncate(start);
                throw incompleteWrite;
            }
        }
    }
}
