package com.unprompted.service;

import com.unprompted.exception.InvalidInputException;
import com.unprompted.exception.NotFoundException;
import com.unprompted.exception.UnpromptedException;
import com.unprompted.model.CommunityPost;
import com.unprompted.model.User;
import com.unprompted.util.Json;
import com.unprompted.util.JsonStore;
import com.unprompted.util.Text;

import java.io.IOException;
import java.time.Instant;
import java.util.ArrayList;
import java.util.LinkedHashMap;
import java.util.Locale;
import java.util.Map;
import java.util.UUID;

/**
 * The Community board: list, filter and sort posts, create a post, toggle an up-vote.
 * Posts are kept in an ArrayList and saved to {@code data/community.json}
 * (copied from {@code seed/community.json} the first time).
 */
public class CommunityService {

    private static final String FILE = "community.json";
    private static final String[] KINDS = {"resource", "discovery", "improvement"};

    private final JsonStore store;
    private final UserService users;
    private int maxNewPosts = Integer.MAX_VALUE; // the public demo lowers this (see setMaxNewPosts)
    private int newPosts = 0;                    // posts created since this service started

    // CONCEPT: Collections — all posts live in one ArrayList.
    private final ArrayList<CommunityPost> posts = new ArrayList<>();

    public CommunityService(JsonStore store, UserService users) {
        this.store = store;
        this.users = users;
    }

    /** Limits how many posts can be created (the public demo allows 20 per visitor). */
    public synchronized void setMaxNewPosts(int maxNewPosts) {
        this.maxNewPosts = maxNewPosts;
    }

    public synchronized void load() throws IOException {
        posts.clear();
        for (Object entry : Json.asList(store.load(FILE))) {
            Map<String, Object> json = Json.asObject(entry);
            if (json == null) {
                System.err.println("[community] Skipping a post that isn't a JSON object.");
                continue;
            }
            try {
                String url = Json.getString(json, "url", null);
                posts.add(new CommunityPost(Json.getString(json, "id", newId()), Json.getString(json, "title", ""),
                        Text.isBlank(url) ? null : url, Json.getString(json, "body", ""),
                        Json.getString(json, "kind", "discovery"), Json.getStringList(json, "tags"),
                        User.fromJson(Json.asObject(json.get("author"))), Json.getInt(json, "votes", 0),
                        Json.getInstant(json, "createdAt"), Json.getStringList(json, "voters")));
            } catch (InvalidInputException ex) {
                System.err.println("[community] Skipping a broken post: " + ex.getMessage());
            }
        }
    }

    /**
     * The JSON for {@code GET /api/community}.
     *
     * @param sort "top" (most votes) or "new" (newest first)
     * @param tag  only posts with this tag; blank means all posts
     */
    public synchronized Map<String, Object> list(String sort, String tag) throws InvalidInputException {
        if (!sort.equals("top") && !sort.equals("new")) {
            throw new InvalidInputException("Unknown sort \"" + sort + "\".", "Use top or new.");
        }
        String wantedTag = tag == null ? "" : normalizeTag(tag);
        ArrayList<CommunityPost> shown = new ArrayList<>();
        for (CommunityPost post : posts) {
            if (wantedTag.isEmpty() || post.getTags().contains(wantedTag)) {
                shown.add(post);
            }
        }
        if (sort.equals("new")) {
            shown.sort((a, b) -> b.getCreatedAt().compareTo(a.getCreatedAt()));
        } else {
            shown.sort((a, b) -> {
                if (a.getVotes() != b.getVotes()) {
                    return Integer.compare(b.getVotes(), a.getVotes());
                }
                return b.getCreatedAt().compareTo(a.getCreatedAt());
            });
        }

        String me = users.getUser().getHandle();
        ArrayList<Map<String, Object>> postJson = new ArrayList<>();
        for (CommunityPost post : shown) {
            postJson.add(post.toJson(me));
        }
        Map<String, Object> json = new LinkedHashMap<>();
        json.put("posts", postJson);
        json.put("tags", tagCounts());
        return json;
    }

    /** Every tag used on any post, with how many posts use it, most-used first. */
    private ArrayList<Map<String, Object>> tagCounts() {
        // CONCEPT: Collections — a LinkedHashMap from tag name to how many posts use it.
        LinkedHashMap<String, Integer> counts = new LinkedHashMap<>();
        for (CommunityPost post : posts) {
            for (String tag : post.getTags()) {
                counts.put(tag, counts.getOrDefault(tag, 0) + 1);
            }
        }
        ArrayList<Map<String, Object>> result = new ArrayList<>();
        for (Map.Entry<String, Integer> entry : counts.entrySet()) {
            Map<String, Object> tag = new LinkedHashMap<>();
            tag.put("name", entry.getKey());
            tag.put("count", entry.getValue());
            result.add(tag);
        }
        result.sort((a, b) -> {
            int byCount = Integer.compare((Integer) b.get("count"), (Integer) a.get("count"));
            return byCount != 0 ? byCount : ((String) a.get("name")).compareTo((String) b.get("name"));
        });
        return result;
    }

    /** Creates a post by the current user ({@code POST /api/community}), after validating every field. */
    public synchronized Map<String, Object> create(Map<String, Object> body) throws UnpromptedException {
        if (newPosts >= maxNewPosts) {
            throw new InvalidInputException("You've reached the limit of " + maxNewPosts + " posts.",
                    "This is a demo. Run the app on your own computer for more.");
        }
        String kind = Json.requireString(body, "kind", "");
        boolean kindOk = false;
        for (String allowed : KINDS) {
            if (allowed.equals(kind)) {
                kindOk = true;
            }
        }
        if (!kindOk) {
            throw new InvalidInputException("Pick what kind of post this is.", "Use resource, discovery or improvement.");
        }

        String title = Text.collapseWhitespace(Json.requireString(body, "title", ""));
        if (title.length() < 4 || title.length() > 120) {
            throw new InvalidInputException("The title must be 4–120 characters (yours is " + title.length() + ").",
                    "Sum up your tip in one short sentence.");
        }

        String text = Json.requireString(body, "body", "").trim();
        if (text.length() < 10 || text.length() > 2000) {
            throw new InvalidInputException("The post text must be 10–2000 characters (yours is " + text.length() + ").",
                    "Explain what you found and why it helps.");
        }

        String url = Json.requireString(body, "url", "").trim();
        if (url.isEmpty()) {
            url = null;
        } else if (!Text.isHttpUrl(url)) {
            throw new InvalidInputException("The link must start with http:// or https://.",
                    "Paste the full address, or leave the link empty.");
        }

        ArrayList<String> tags = new ArrayList<>();
        for (String raw : Json.requireStringList(body, "tags")) { // 400 if "tags" isn't a list of strings
            String tag = normalizeTag(raw);
            if (tag.length() > 30) {
                throw new InvalidInputException("Tags can be at most 30 characters.", "Use short tags like \"testing\".");
            }
            if (!tag.isEmpty() && !tags.contains(tag)) {
                tags.add(tag);
            }
        }
        if (tags.size() > 5) {
            throw new InvalidInputException("A post can have at most 5 tags.", "Keep the 5 that fit best.");
        }

        User me = users.getUser();
        // CONCEPT: Composition — the post stores a copy of the author, not the live User object.
        CommunityPost post = new CommunityPost(newId(), title, url, text, kind, tags, me.copy(), 0,
                Instant.now(), new ArrayList<>());
        posts.add(0, post);
        try {
            persist();
        } catch (UnpromptedException ex) {
            posts.remove(post); // undo, so memory and disk stay the same
            throw ex;
        }
        newPosts++;
        return post.toJson(me.getHandle());
    }

    /** Up-votes a post, or removes the vote if the user already voted ({@code POST /api/community/{id}/vote}). */
    public synchronized Map<String, Object> toggleVote(String id) throws UnpromptedException {
        CommunityPost post = find(id);
        String handle = users.getUser().getHandle();
        boolean votedNow = post.toggleVote(handle);
        try {
            persist();
        } catch (UnpromptedException ex) {
            post.toggleVote(handle); // toggling again undoes the vote
            throw ex;
        }
        Map<String, Object> json = new LinkedHashMap<>();
        json.put("votes", post.getVotes());
        json.put("votedByMe", votedNow);
        return json;
    }

    /**
     * Stops the user from taking a handle that another community member already uses.
     *
     * @param newHandle the handle the user wants
     * @param myHandle  the user's current handle (keeping your own handle is fine)
     */
    public synchronized void checkHandleAvailable(String newHandle, String myHandle) throws InvalidInputException {
        if (newHandle == null || newHandle.equals(myHandle)) {
            return;
        }
        for (CommunityPost post : posts) {
            if (post.getAuthor().getHandle().equals(newHandle)) {
                throw new InvalidInputException("@" + newHandle + " is already used by another community member.",
                        "Pick a different handle.");
            }
        }
    }

    /** After the user changes name/handle, update their posts and votes so they still count as theirs. */
    public synchronized void renameUser(String oldHandle, User updated) throws UnpromptedException {
        // Remember what we change, so it can be undone if saving fails.
        ArrayList<CommunityPost> changedAuthors = new ArrayList<>();
        ArrayList<User> oldAuthors = new ArrayList<>();
        ArrayList<CommunityPost> changedVotes = new ArrayList<>();
        for (CommunityPost post : posts) {
            if (post.getAuthor().getHandle().equals(oldHandle)) {
                changedAuthors.add(post);
                oldAuthors.add(post.getAuthor());
                post.setAuthor(updated.copy());
            }
            int index = post.getVoters().indexOf(oldHandle);
            if (index >= 0 && !oldHandle.equals(updated.getHandle())) {
                post.getVoters().set(index, updated.getHandle());
                changedVotes.add(post);
            }
        }
        try {
            persist();
        } catch (UnpromptedException ex) {
            for (int i = 0; i < changedAuthors.size(); i++) {
                changedAuthors.get(i).setAuthor(oldAuthors.get(i));
            }
            for (CommunityPost post : changedVotes) {
                post.getVoters().set(post.getVoters().indexOf(updated.getHandle()), oldHandle);
            }
            throw ex;
        }
    }

    public synchronized int countPostsBy(String handle) {
        int count = 0;
        for (CommunityPost post : posts) {
            if (post.getAuthor().getHandle().equals(handle)) {
                count++;
            }
        }
        return count;
    }

    public synchronized int votesReceivedBy(String handle) {
        int total = 0;
        for (CommunityPost post : posts) {
            if (post.getAuthor().getHandle().equals(handle)) {
                total += post.getVotes();
            }
        }
        return total;
    }

    private CommunityPost find(String id) throws NotFoundException {
        for (CommunityPost post : posts) {
            if (post.getId().equals(id)) {
                return post;
            }
        }
        throw new NotFoundException("That post doesn't exist (maybe it was removed).", "Refresh the community page.");
    }

    /** "#Testing " → "testing". */
    private static String normalizeTag(String tag) {
        return tag.trim().replaceFirst("^#+", "").toLowerCase(Locale.ROOT).replaceAll("\\s+", "-");
    }

    private static String newId() {
        return "post-" + UUID.randomUUID().toString().substring(0, 8);
    }

    private void persist() throws UnpromptedException {
        ArrayList<Map<String, Object>> json = new ArrayList<>();
        for (CommunityPost post : posts) {
            json.add(post.toStorageJson());
        }
        try {
            store.save(FILE, json);
        } catch (IOException ex) {
            throw new UnpromptedException("INTERNAL", "The community board couldn't be saved to disk.",
                    "Check that the data folder isn't read-only.", 500, ex);
        }
    }
}
