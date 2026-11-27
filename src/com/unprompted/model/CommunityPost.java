package com.unprompted.model;

import java.time.Instant;
import java.util.ArrayList;
import java.util.LinkedHashMap;
import java.util.Map;

/**
 * A tip shared on the Community page: a great resource, a discovery, or an improvement someone
 * made to an AI-built project.
 *
 * CONCEPT: Collections — the people who up-voted are kept in an ArrayList of handles, so a vote
 * can be toggled (added or removed) and nobody votes twice.
 * CONCEPT: Composition — each post HAS-A User (a snapshot of its author).
 */
public class CommunityPost {

    private String id;
    private String title;
    private String url; // may be null
    private String body;
    private String kind; // resource | discovery | improvement
    private ArrayList<String> tags;
    private User author;
    private int votes;
    private Instant createdAt;
    private ArrayList<String> voters;

    public CommunityPost(String id, String title, String url, String body, String kind, ArrayList<String> tags,
                         User author, int votes, Instant createdAt, ArrayList<String> voters) {
        this.id = id;
        this.title = title;
        this.url = url;
        this.body = body;
        this.kind = kind;
        this.tags = tags == null ? new ArrayList<>() : tags;
        this.author = author;
        this.votes = Math.max(0, votes);
        this.createdAt = createdAt == null ? Instant.now() : createdAt;
        this.voters = voters == null ? new ArrayList<>() : voters;
    }

    /** True when this handle has up-voted the post. */
    public boolean hasVoted(String handle) {
        return voters.contains(handle);
    }

    /**
     * Adds the handle's vote, or takes it back if they already voted.
     *
     * @return true if the post is now up-voted by this handle
     */
    public boolean toggleVote(String handle) {
        if (voters.contains(handle)) {
            voters.remove(handle);
            votes = Math.max(0, votes - 1);
            return false;
        }
        voters.add(handle);
        votes++;
        return true;
    }

    /** The public JSON shape from CONTRACT.md (as seen by the given viewer). */
    public Map<String, Object> toJson(String viewerHandle) {
        Map<String, Object> json = new LinkedHashMap<>();
        json.put("id", id);
        json.put("kind", kind);
        json.put("title", title);
        json.put("url", url);
        json.put("body", body);
        json.put("tags", new ArrayList<>(tags));
        Map<String, Object> authorJson = new LinkedHashMap<>();
        authorJson.put("name", author.getName());
        authorJson.put("handle", author.getHandle());
        authorJson.put("initials", author.getInitials());
        json.put("author", authorJson);
        json.put("votes", votes);
        json.put("votedByMe", hasVoted(viewerHandle));
        json.put("createdAt", createdAt);
        return json;
    }

    /** The JSON stored in data/community.json: the public shape plus the voter list. */
    public Map<String, Object> toStorageJson() {
        Map<String, Object> json = toJson("");
        json.remove("votedByMe");
        json.put("author", author.toJson());
        json.put("voters", new ArrayList<>(voters));
        return json;
    }

    public String getId() {
        return id;
    }

    public String getTitle() {
        return title;
    }

    public String getUrl() {
        return url;
    }

    public String getBody() {
        return body;
    }

    public String getKind() {
        return kind;
    }

    public ArrayList<String> getTags() {
        return tags;
    }

    public User getAuthor() {
        return author;
    }

    public void setAuthor(User author) {
        this.author = author;
    }

    public int getVotes() {
        return votes;
    }

    public Instant getCreatedAt() {
        return createdAt;
    }

    public ArrayList<String> getVoters() {
        return voters;
    }
}
