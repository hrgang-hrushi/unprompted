package com.unprompted.util;

import java.io.BufferedWriter;
import java.io.IOException;
import java.nio.charset.StandardCharsets;
import java.nio.file.AtomicMoveNotSupportedException;
import java.nio.file.Files;
import java.nio.file.Path;
import java.nio.file.StandardCopyOption;

/**
 * Loads and saves JSON files in the {@code data/} folder.
 *
 * <p>Saving is "atomic": we write to a temporary file first and then rename it over the real
 * one, so a crash half-way through never leaves a broken, half-written library.json.</p>
 */
public class JsonStore {

    private final Path dataDir;
    private final Path seedDir;

    public JsonStore(Path dataDir, Path seedDir) {
        this.dataDir = dataDir;
        this.seedDir = seedDir;
    }

    /**
     * A store that never touches the disk: {@link #load} only reads seed/ and {@link #save} does
     * nothing. Used by the public demo ({@code PUBLIC_MODE=true}), where every visitor's data
     * lives in memory only and is gone when the server restarts.
     */
    public static JsonStore inMemory(Path seedDir) {
        return new JsonStore(null, seedDir);
    }

    /** True for a store made by {@link #inMemory}. */
    public boolean isInMemory() {
        return dataDir == null;
    }

    public Path getDataDir() {
        return dataDir;
    }

    public Path getSeedDir() {
        return seedDir;
    }

    /**
     * Loads data/&lt;fileName&gt;. On the very first run the file doesn't exist yet, so it is
     * copied from seed/&lt;fileName&gt; when a seed exists. Returns null when there is neither.
     * A corrupted file is moved aside to *.broken and the seed is tried once instead; if the
     * seed is broken too, null (empty data) is returned with a warning.
     */
    public Object load(String fileName) throws IOException {
        return load(fileName, false);
    }

    private Object load(String fileName, boolean isRetry) throws IOException {
        if (dataDir == null) {
            return loadSeed(fileName); // in-memory mode: the seed is the starting point, nothing is copied
        }
        Path file = dataDir.resolve(fileName);
        if (!Files.exists(file)) {
            Path seed = seedDir.resolve(fileName);
            if (!Files.exists(seed)) {
                return null;
            }
            Files.createDirectories(dataDir);
            Files.copy(seed, file);
        }
        String text = Files.readString(file, StandardCharsets.UTF_8);
        try {
            return Json.parse(text);
        } catch (IllegalArgumentException ex) {
            if (isRetry) {
                // The copy we just made from seed/ is broken as well: give up and start empty.
                System.err.println("[store] seed/" + fileName + " is not valid JSON either (" + ex.getMessage()
                        + "). Starting with empty data.");
                Files.deleteIfExists(file);
                return null;
            }
            System.err.println("[store] " + file + " is not valid JSON (" + ex.getMessage()
                    + "). Moving it to " + fileName + ".broken and starting fresh.");
            Files.move(file, dataDir.resolve(fileName + ".broken"), StandardCopyOption.REPLACE_EXISTING);
            return load(fileName, true); // retry once (this copies the seed again, if there is one)
        }
    }

    /** Reads a file from seed/ only (never copied into data/). Returns null if it is missing. */
    public Object loadSeed(String fileName) throws IOException {
        Path seed = seedDir.resolve(fileName);
        if (!Files.exists(seed)) {
            return null;
        }
        return Json.parse(Files.readString(seed, StandardCharsets.UTF_8));
    }

    /** Writes the value as pretty JSON to data/&lt;fileName&gt; safely (temp file + rename). */
    public synchronized void save(String fileName, Object value) throws IOException {
        if (dataDir == null) {
            return; // in-memory mode: the service already holds the data; there is nothing to write
        }
        Files.createDirectories(dataDir);
        Path target = dataDir.resolve(fileName);
        Path temp = dataDir.resolve(fileName + ".tmp");
        // CONCEPT: Exception Handling — try-with-resources closes the writer automatically.
        try (BufferedWriter writer = Files.newBufferedWriter(temp, StandardCharsets.UTF_8)) {
            writer.write(Json.writePretty(value));
            writer.newLine();
        }
        try {
            Files.move(temp, target, StandardCopyOption.REPLACE_EXISTING, StandardCopyOption.ATOMIC_MOVE);
        } catch (AtomicMoveNotSupportedException ex) {
            Files.move(temp, target, StandardCopyOption.REPLACE_EXISTING);
        }
    }
}
