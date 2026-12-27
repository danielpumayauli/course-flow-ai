package api

import (
	"net/http/httptest"
	"testing"
)

func TestExtractClientIP(t *testing.T) {
	tests := []struct {
		name       string
		xff        string
		xri        string
		remoteAddr string
		want       string
	}{
		{
			name:       "x-forwarded-for takes first ip",
			xff:        "203.0.113.10, 10.0.0.1",
			xri:        "198.51.100.2",
			remoteAddr: "127.0.0.1:54321",
			want:       "203.0.113.10",
		},
		{
			name:       "x-real-ip fallback",
			xri:        "198.51.100.2",
			remoteAddr: "127.0.0.1:54321",
			want:       "198.51.100.2",
		},
		{
			name:       "remote addr fallback strips port",
			remoteAddr: "192.0.2.5:12345",
			want:       "192.0.2.5",
		},
	}

	for _, tc := range tests {
		t.Run(tc.name, func(t *testing.T) {
			req := httptest.NewRequest("GET", "/api/health", nil)
			if tc.xff != "" {
				req.Header.Set("X-Forwarded-For", tc.xff)
			}
			if tc.xri != "" {
				req.Header.Set("X-Real-IP", tc.xri)
			}
			req.RemoteAddr = tc.remoteAddr

			got := ExtractClientIP(req)
			if got != tc.want {
				t.Fatalf("ExtractClientIP() = %q, want %q", got, tc.want)
			}
		})
	}
}
