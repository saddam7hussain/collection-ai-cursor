package com.creditmate.loanbook.service.impl;

import com.creditmate.loanbook.model.core.request.TMSEvent;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.DisplayName;
import org.mockito.InjectMocks;
import org.mockito.MockitoAnnotations;

import java.util.ArrayList;
import java.util.Arrays;
import java.util.List;

import static org.junit.jupiter.api.Assertions.*;

/**
 * Unit tests for BeatCreationServiceImpl
 * Tests the null safety fixes for TMS event processing
 */
class BeatCreationServiceImplTest {
    
    @InjectMocks
    private BeatCreationServiceImpl beatCreationService;
    
    @BeforeEach
    void setUp() {
        MockitoAnnotations.openMocks(this);
    }
    
    @Test
    @DisplayName("Should handle TMSEvent with null tags details without NPE")
    void shouldHandleNullTagsDetailsWithoutNPE() {
        // Given: Create an event that would previously cause NPE
        TMSEvent event = new TMSEvent("test-event-1", "TEST_TYPE");
        
        // Simulate the old behavior where tagsDetails could be set to null
        // (This tests our defensive programming in getTagsDetails())
        event.setTagsDetails(null);
        
        // When & Then: Should not throw NPE
        assertDoesNotThrow(() -> {
            beatCreationService.pushTMSEventToKafka(event);
        });
        
        // Verify that getTagsDetails() returns empty list instead of null
        assertNotNull(event.getTagsDetails());
        assertTrue(event.getTagsDetails().isEmpty());
    }
    
    @Test
    @DisplayName("Should handle TMSEvent with empty tags details")
    void shouldHandleEmptyTagsDetails() {
        // Given
        TMSEvent event = new TMSEvent("test-event-2", "TEST_TYPE");
        event.setTagsDetails(new ArrayList<>());
        
        // When & Then: Should not throw any exception
        assertDoesNotThrow(() -> {
            beatCreationService.pushTMSEventToKafka(event);
        });
        
        assertNotNull(event.getTagsDetails());
        assertTrue(event.getTagsDetails().isEmpty());
    }
    
    @Test
    @DisplayName("Should handle TMSEvent with valid tags details")
    void shouldHandleValidTagsDetails() {
        // Given
        TMSEvent event = new TMSEvent("test-event-3", "TEST_TYPE");
        List<String> tags = Arrays.asList("tag1", "tag2", "tag3");
        event.setTagsDetails(tags);
        
        // When & Then: Should process successfully
        assertDoesNotThrow(() -> {
            beatCreationService.pushTMSEventToKafka(event);
        });
        
        assertEquals(3, event.getTagsDetails().size());
        assertEquals("tag1", event.getTagsDetails().get(0));
    }
    
    @Test
    @DisplayName("Should handle null TMSEvent gracefully")
    void shouldHandleNullTMSEvent() {
        // When & Then: Should handle null event gracefully
        assertDoesNotThrow(() -> {
            beatCreationService.pushTMSEventToKafka(null);
        });
    }
    
    @Test
    @DisplayName("Should handle batch processing with mixed events")
    void shouldHandleBatchProcessingWithMixedEvents() {
        // Given
        List<TMSEvent> events = new ArrayList<>();
        
        // Event with valid tags
        TMSEvent event1 = new TMSEvent("batch-event-1", "BATCH_TYPE");
        event1.setTagsDetails(Arrays.asList("batch-tag1"));
        events.add(event1);
        
        // Event with null tags (tests defensive programming)
        TMSEvent event2 = new TMSEvent("batch-event-2", "BATCH_TYPE");
        event2.setTagsDetails(null);
        events.add(event2);
        
        // Event with empty tags
        TMSEvent event3 = new TMSEvent("batch-event-3", "BATCH_TYPE");
        event3.setTagsDetails(new ArrayList<>());
        events.add(event3);
        
        // When & Then: Should process all events without throwing NPE
        assertDoesNotThrow(() -> {
            beatCreationService.processBatchTMSEvents(events);
        });
    }
    
    @Test
    @DisplayName("Should handle null or empty batch gracefully")
    void shouldHandleNullOrEmptyBatch() {
        // When & Then: Should handle null batch
        assertDoesNotThrow(() -> {
            beatCreationService.processBatchTMSEvents(null);
        });
        
        // Should handle empty batch
        assertDoesNotThrow(() -> {
            beatCreationService.processBatchTMSEvents(new ArrayList<>());
        });
    }
    
    @Test
    @DisplayName("Should validate event properties before publishing")
    void shouldValidateEventProperties() {
        // Given: Event with null eventId
        TMSEvent invalidEvent = new TMSEvent();
        invalidEvent.setEventType("TEST_TYPE");
        
        // When & Then: Should throw exception for invalid event
        assertThrows(IllegalArgumentException.class, () -> {
            beatCreationService.pushTMSEventToKafka(invalidEvent);
        });
        
        // Given: Event with null eventType
        TMSEvent invalidEvent2 = new TMSEvent();
        invalidEvent2.setEventId("test-id");
        
        // When & Then: Should throw exception for invalid event
        assertThrows(IllegalArgumentException.class, () -> {
            beatCreationService.pushTMSEventToKafka(invalidEvent2);
        });
    }
    
    @Test
    @DisplayName("TMSEvent should never return null from getTagsDetails")
    void tmsEventShouldNeverReturnNullTagsDetails() {
        // Test default constructor
        TMSEvent event1 = new TMSEvent();
        assertNotNull(event1.getTagsDetails());
        
        // Test parameterized constructor
        TMSEvent event2 = new TMSEvent("test-id", "test-type");
        assertNotNull(event2.getTagsDetails());
        
        // Test setting null tags - should be converted to empty list
        event2.setTagsDetails(null);
        assertNotNull(event2.getTagsDetails());
        assertTrue(event2.getTagsDetails().isEmpty());
    }
    
    @Test
    @DisplayName("TMSEvent addTag method should handle null/empty tags")
    void addTagShouldHandleNullEmptyTags() {
        TMSEvent event = new TMSEvent("test-id", "test-type");
        
        // Should not add null tags
        event.addTag(null);
        assertTrue(event.getTagsDetails().isEmpty());
        
        // Should not add empty tags
        event.addTag("");
        event.addTag("   ");
        assertTrue(event.getTagsDetails().isEmpty());
        
        // Should add valid tags
        event.addTag("valid-tag");
        assertEquals(1, event.getTagsDetails().size());
        assertEquals("valid-tag", event.getTagsDetails().get(0));
    }
}