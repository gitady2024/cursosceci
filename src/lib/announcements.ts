import type { SupabaseClient } from '@supabase/supabase-js';
import type { AnnouncementCategory } from '@/types/database';

export async function postBoardActivity(
  supabase: SupabaseClient,
  params: {
    courseId: string;
    cohortId?: string | null;
    authorId: string;
    title: string;
    body: string;
    category: AnnouncementCategory;
  }
) {
  await supabase.from('announcements').insert({
    course_id: params.courseId,
    cohort_id: params.cohortId ?? null,
    author_id: params.authorId,
    title: params.title,
    body: params.body,
    category: params.category,
    is_pinned: false,
  });
}
