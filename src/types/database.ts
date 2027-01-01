export type UserRole = 'coordinacion' | 'profesor' | 'alumno';

export interface TeacherScheduleSlot {
  day: string;
  schedule: string;
}

export interface TeacherInvite {
  id: string;
  code: string;
  course_id: string | null;
  cohort_id: string | null;
  label: string | null;
  created_by: string | null;
  used_by: string | null;
  used_by_email: string | null;
  used_at: string | null;
  revoked_at: string | null;
  created_at: string;
}

export interface Profile {
  id: string;
  full_name: string;
  email: string;
  role: UserRole;
  avatar_url: string | null;
  created_at: string;
  preferred_day?: string | null;
  preferred_schedule?: string | null;
  dni?: string | null;
  age?: number | null;
  phone?: string | null;
  department?: string | null;
  locality?: string | null;
  study_place?: string | null;
  is_working?: string | null;
  has_device_internet?: string | null;
  has_digital_skills?: string | null;
  has_ai_knowledge?: string | null;
  referral_source?: string | null;
  assigned_teacher_id?: string | null;
  must_change_password?: boolean;
  teaching_schedule?: TeacherScheduleSlot[] | null;
}

export interface Course {
  id: string;
  title: string;
  code: string;
  edition: string;
  modality?: string;
  description: string | null;
  is_active: boolean;
  created_at: string;
}

export interface Cohort {
  id: string;
  course_id: string;
  name: string;
  code: string;
  start_date: string | null;
  end_date: string | null;
  is_active: boolean;
  is_open_for_enrollment: boolean;
  class_1_attendance_open?: boolean;
  class_2_attendance_open?: boolean;
  max_students_per_teacher?: number | null;
  created_at: string;
  courses?: Course;
}

export interface CohortTeacher {
  id: string;
  cohort_id: string;
  teacher_id: string;
  is_active: boolean;
  max_students: number | null;
  invited_at: string | null;
  activated_at: string | null;
  created_at: string;
  updated_at: string;
}

export interface AttendanceSubmission {
  id: string;
  cohort_id: string;
  student_id: string;
  class_number: 1 | 2;
  student_name: string;
  student_email: string;
  student_dni: string;
  class_date: string;
  teacher_name: string;
  class_duration: string;
  favorite_topics: string;
  modality: 'Presencial' | 'Online (por Internet)';
  establishment: string | null;
  submitted_at: string;
}

export interface Enrollment {
  id: string;
  course_id: string;
  cohort_id: string | null;
  user_id: string;
  role: 'profesor' | 'alumno';
  assigned_teacher_id?: string | null;
  class_1_attended?: boolean;
  class_2_attended?: boolean;
  enrolled_at: string;
  profiles?: Profile;
}

export interface WorkspaceRoom {
  id: string;
  name: string;
  workspace_email: string;
  is_active: boolean;
  notes: string | null;
  created_at: string;
}

export type RecordingStatus = 'pending' | 'published' | 'not_found';

export interface CourseModule {
  id: string;
  course_id: string;
  cohort_id?: string | null;
  teacher_id?: string | null;
  workspace_room_id?: string | null;
  class_number?: 1 | 2 | null;
  duration_minutes?: number;
  google_event_id?: string | null;
  recording_status?: RecordingStatus;
  reminder_48h_sent_at?: string | null;
  title: string;
  description: string | null;
  order_index: number;
  class_date: string | null;
  meeting_url: string | null;
  is_published: boolean;
  created_by: string | null;
  created_at: string;
  workspace_rooms?: WorkspaceRoom | null;
  teacher?: Pick<Profile, 'id' | 'full_name' | 'email'> | null;
}

export type ResourceType = 'file' | 'link' | 'text';

export interface Resource {
  id: string;
  course_id: string;
  cohort_id?: string | null;
  module_id: string | null;
  teacher_id?: string | null;
  title: string;
  description: string | null;
  resource_type: ResourceType;
  file_path: string | null;
  file_name: string | null;
  external_url: string | null;
  content_text: string | null;
  author_id: string;
  author_role: 'coordinacion' | 'profesor';
  unlock_at: string | null;
  is_visible_to_students?: boolean;
  created_at: string;
  updated_at: string;
  profiles?: Pick<Profile, 'id' | 'full_name' | 'role'>;
}

export type AnnouncementCategory = 'general' | 'clase' | 'recurso' | 'examen' | 'encuesta';

export interface Announcement {
  id: string;
  course_id: string;
  cohort_id?: string | null;
  author_id: string;
  title: string;
  body: string;
  category: AnnouncementCategory;
  is_pinned: boolean;
  created_at: string;
  profiles?: Pick<Profile, 'id' | 'full_name' | 'role'>;
}

export type NotificationType = 'enrollment' | 'class_date' | 'resource' | 'exam' | 'survey' | 'general';

export interface Notification {
  id: string;
  user_id: string;
  course_id: string | null;
  cohort_id?: string | null;
  type: NotificationType;
  title: string;
  message: string;
  link_url: string | null;
  is_read: boolean;
  created_at: string;
}

export interface Exam {
  id: string;
  course_id: string;
  cohort_id?: string | null;
  module_id: string | null;
  title: string;
  description: string | null;
  passing_score: number;
  max_attempts: number;
  question_count: number;
  time_limit_minutes: number | null;
  is_published: boolean;
  created_by: string | null;
  created_at: string;
}

export interface ExamQuestionPublic {
  id: string;
  order_index: number;
  question_text: string;
  options: string[];
  points?: number;
}

export interface ExamQuestionFull extends ExamQuestionPublic {
  exam_id: string;
  correct_option_index: number;
  explanation: string | null;
}

export interface ExamFeedbackItem {
  question_id: string;
  question_text: string;
  selected_index: number | null;
  correct_index: number;
  is_correct: boolean;
  explanation: string | null;
}

export interface ExamAttempt {
  id: string;
  exam_id: string;
  student_id: string;
  attempt_number: number;
  answers: Record<string, number>;
  correct_count: number;
  total_questions: number;
  score_percent: number;
  passed: boolean;
  feedback: ExamFeedbackItem[];
  submitted_at: string;
}

export type SurveyTargetRole = 'all' | 'alumno' | 'profesor';
export type SurveyQuestionType = 'rating' | 'choice' | 'text';

export interface Survey {
  id: string;
  course_id: string;
  cohort_id?: string | null;
  title: string;
  description: string | null;
  target_role: SurveyTargetRole;
  is_anonymous: boolean;
  is_published: boolean;
  created_by: string | null;
  created_at: string;
}

export interface SurveyQuestion {
  id: string;
  survey_id: string;
  order_index: number;
  section_title?: string | null;
  question_text: string;
  question_type: SurveyQuestionType;
  options: string[] | null;
}

export interface SurveyResponse {
  id: string;
  survey_id: string;
  respondent_id: string | null;
  answers: Record<string, string | number>;
  submitted_at: string;
  profiles?: Pick<Profile, 'id' | 'full_name' | 'email' | 'role'> | null;
}

export type ConsultationStatus = 'abierta' | 'respondida' | 'cerrada';

export interface Consultation {
  id: string;
  course_id: string;
  cohort_id: string | null;
  student_id: string;
  teacher_id: string;
  subject: string;
  status: ConsultationStatus;
  created_at: string;
  updated_at: string;
  student?: Pick<Profile, 'id' | 'full_name' | 'email'> | null;
  teacher?: Pick<Profile, 'id' | 'full_name' | 'email'> | null;
}

export interface ConsultationMessage {
  id: string;
  consultation_id: string;
  sender_id: string;
  body: string;
  created_at: string;
  sender?: Pick<Profile, 'id' | 'full_name' | 'role'> | null;
}
