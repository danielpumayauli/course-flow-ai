package sse

import (
	"testing"
	"time"
)

func TestBroker_PublishAndSubscribe(t *testing.T) {
	b := NewBroker()
	ch, unsub := b.Subscribe("run-1")
	defer unsub()

	b.Publish("run-1", "module_started", map[string]string{"title": "M1"})
	b.Publish("run-other", "module_started", map[string]string{"title": "Other"})

	select {
	case ev := <-ch:
		if ev.Name != "module_started" {
			t.Fatalf("expected module_started, got %q", ev.Name)
		}
		if string(ev.Data) != `{"title":"M1"}` {
			t.Fatalf("unexpected data: %s", string(ev.Data))
		}
	case <-time.After(time.Second):
		t.Fatal("timed out waiting for SSE event")
	}
}
