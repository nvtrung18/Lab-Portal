-- ============================================================
-- V86__repeating_alerts.sql
-- Giới hạn cảnh báo lặp lại do tác vụ nền gửi (ví dụ: không tìm được người vệ sinh sau ca).
-- Mỗi cặp (loại sự kiện, đối tượng) chỉ được báo tối đa N lần, các lần cách nhau ít nhất một khoảng thời gian;
-- sau đó tác vụ nền vẫn chạy nhưng không báo nữa.
-- ============================================================
CREATE TABLE repeating_alerts (
    id BIGINT PRIMARY KEY AUTO_INCREMENT,
    event_type VARCHAR(100) NOT NULL,
    target_id BIGINT NOT NULL,
    sent_count INT NOT NULL,
    last_sent_at TIMESTAMP(6) NOT NULL,

    CONSTRAINT uk_repeating_alert_event_target UNIQUE (event_type, target_id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
