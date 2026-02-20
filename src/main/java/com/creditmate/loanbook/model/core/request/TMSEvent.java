package com.creditmate.loanbook.model.core.request;

import java.util.ArrayList;
import java.util.List;

/**
 * TMS Event model class
 * Fixed version that handles null tags properly
 */
public class TMSEvent {
    
    private List<String> tagsDetails;
    private String eventId;
    private String eventType;
    private Long timestamp;
    
    public TMSEvent() {
        // Initialize tagsDetails to empty list to prevent null pointer exceptions
        this.tagsDetails = new ArrayList<>();
        this.timestamp = System.currentTimeMillis();
    }
    
    public TMSEvent(String eventId, String eventType) {
        this();
        this.eventId = eventId;
        this.eventType = eventType;
    }
    
    /**
     * Returns tags details list - never returns null
     * Fixed: Always returns a non-null list to prevent NPE
     */
    public List<String> getTagsDetails() {
        // Defensive programming: return empty list if somehow null
        return tagsDetails != null ? tagsDetails : new ArrayList<>();
    }
    
    /**
     * Sets tags details with null safety
     */
    public void setTagsDetails(List<String> tagsDetails) {
        // Defensive programming: don't allow null assignment
        this.tagsDetails = tagsDetails != null ? tagsDetails : new ArrayList<>();
    }
    
    public String getEventId() {
        return eventId;
    }
    
    public void setEventId(String eventId) {
        this.eventId = eventId;
    }
    
    public String getEventType() {
        return eventType;
    }
    
    public void setEventType(String eventType) {
        this.eventType = eventType;
    }
    
    public Long getTimestamp() {
        return timestamp;
    }
    
    public void setTimestamp(Long timestamp) {
        this.timestamp = timestamp;
    }
    
    /**
     * Adds a tag safely
     */
    public void addTag(String tag) {
        if (tag != null && !tag.trim().isEmpty()) {
            getTagsDetails().add(tag);
        }
    }
    
    /**
     * Checks if event has tags
     */
    public boolean hasTags() {
        return getTagsDetails() != null && !getTagsDetails().isEmpty();
    }
}