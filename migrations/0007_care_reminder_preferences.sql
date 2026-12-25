CREATE TABLE IF NOT EXISTS care_reminder_preferences (
    user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    schedule_id INTEGER NOT NULL REFERENCES care_schedules(id) ON DELETE CASCADE,
    reset_date TEXT,
    previous_reset_date TEXT,
    resume_date TEXT,
    ignored_on TEXT,
    operation_id TEXT,
    PRIMARY KEY (user_id, schedule_id)
);
CREATE INDEX IF NOT EXISTS idx_reminder_preferences_schedule ON care_reminder_preferences(schedule_id);
