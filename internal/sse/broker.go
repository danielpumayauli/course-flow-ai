package sse

import (
	"encoding/json"
	"sync"
)

type Event struct {
	Name string
	Data []byte
}

type Broker struct {
	mu          sync.RWMutex
	subscribers map[string]map[chan Event]struct{}
}

func NewBroker() *Broker {
	return &Broker{
		subscribers: make(map[string]map[chan Event]struct{}),
	}
}

func (b *Broker) Subscribe(runID string) (<-chan Event, func()) {
	ch := make(chan Event, 32)

	b.mu.Lock()
	if b.subscribers[runID] == nil {
		b.subscribers[runID] = make(map[chan Event]struct{})
	}
	b.subscribers[runID][ch] = struct{}{}
	b.mu.Unlock()

	unsubscribe := func() {
		b.mu.Lock()
		if subs, ok := b.subscribers[runID]; ok {
			if _, exists := subs[ch]; exists {
				delete(subs, ch)
				close(ch)
			}
			if len(subs) == 0 {
				delete(b.subscribers, runID)
			}
		}
		b.mu.Unlock()
	}

	return ch, unsubscribe
}

func (b *Broker) Publish(runID, eventName string, data any) {
	payload, err := json.Marshal(data)
	if err != nil {
		return
	}

	ev := Event{
		Name: eventName,
		Data: payload,
	}

	b.mu.RLock()
	subs := b.subscribers[runID]
	for ch := range subs {
		select {
		case ch <- ev:
		default:
			// Drop if subscriber buffer is full so workers are never blocked.
		}
	}
	b.mu.RUnlock()
}
