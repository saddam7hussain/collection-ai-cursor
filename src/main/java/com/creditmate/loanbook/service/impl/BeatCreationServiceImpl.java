package com.creditmate.loanbook.service.impl;

import com.creditmate.loanbook.model.core.request.TMSEvent;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.stereotype.Service;

import java.util.List;

/**
 * Beat Creation Service Implementation
 * Fixed version with proper null safety for TMS event processing
 */
@Service
public class BeatCreationServiceImpl {
    
    private static final Logger logger = LoggerFactory.getLogger(BeatCreationServiceImpl.class);
    
    /**
     * Processes TMS events for Kafka publishing with null safety
     * Fixed: Added proper null checking to prevent NPE
     */
    public void pushTMSEventToKafka(TMSEvent event) {
        try {
            if (event == null) {
                logger.error("TMSEvent is null, cannot process");
                return;
            }
            
            logger.info("Processing TMS event: {} with type: {}", event.getEventId(), event.getEventType());
            
            // Fixed: Safe access to tags details with null checking
            List<String> tagsDetails = event.getTagsDetails();
            
            if (tagsDetails == null || tagsDetails.isEmpty()) {
                logger.warn("TMS event {} has no tags details, proceeding with empty tags", event.getEventId());
                // Continue processing with empty tags rather than failing
                publishToKafka(event, null);
            } else {
                // Safe to access list elements now
                logger.info("TMS event {} has {} tags", event.getEventId(), tagsDetails.size());
                
                // Example of safe list access - check bounds first
                String firstTag = tagsDetails.size() > 0 ? tagsDetails.get(0) : "NO_TAG";
                logger.debug("First tag: {}", firstTag);
                
                publishToKafka(event, tagsDetails);
            }
            
            logger.info("Successfully processed TMS event: {}", event.getEventId());
            
        } catch (Exception e) {
            logger.error("Error while pushing TMS event to kafka: {}", e.getMessage(), e);
            throw new RuntimeException("Failed to process TMS event", e);
        }
    }
    
    /**
     * Mock Kafka publishing method
     */
    private void publishToKafka(TMSEvent event, List<String> tags) {
        // Simulate Kafka publishing
        logger.info("Publishing to Kafka - Event: {}, Tags count: {}", 
                   event.getEventId(), 
                   tags != null ? tags.size() : 0);
        
        // Additional validation before publishing
        validateEventForPublishing(event);
        
        // Mock Kafka producer call
        // kafkaTemplate.send("tms-events-topic", event);
    }
    
    /**
     * Validates event before Kafka publishing
     */
    private void validateEventForPublishing(TMSEvent event) {
        if (event.getEventId() == null || event.getEventId().trim().isEmpty()) {
            throw new IllegalArgumentException("Event ID cannot be null or empty");
        }
        
        if (event.getEventType() == null || event.getEventType().trim().isEmpty()) {
            throw new IllegalArgumentException("Event type cannot be null or empty");
        }
        
        // Ensure tags details is never null (defensive programming)
        if (event.getTagsDetails() == null) {
            logger.warn("TagsDetails was null for event {}, this should not happen with fixed TMSEvent", 
                       event.getEventId());
        }
    }
    
    /**
     * Batch processing method with enhanced error handling
     */
    public void processBatchTMSEvents(List<TMSEvent> events) {
        if (events == null || events.isEmpty()) {
            logger.warn("No TMS events to process in batch");
            return;
        }
        
        logger.info("Processing batch of {} TMS events", events.size());
        
        int processed = 0;
        int failed = 0;
        
        for (TMSEvent event : events) {
            try {
                pushTMSEventToKafka(event);
                processed++;
            } catch (Exception e) {
                failed++;
                logger.error("Failed to process event {} in batch: {}", 
                           event != null ? event.getEventId() : "NULL", 
                           e.getMessage());
            }
        }
        
        logger.info("Batch processing complete - Processed: {}, Failed: {}", processed, failed);
    }
}