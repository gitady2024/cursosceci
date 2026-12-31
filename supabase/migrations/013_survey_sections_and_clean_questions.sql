-- ============================================================================
-- Migration 013: Add section_title to survey_questions and update survey
-- ============================================================================

alter table public.survey_questions
  add column if not exists section_title text;

do $$
declare
  v_survey_id uuid;
begin
  select id into v_survey_id
  from public.surveys
  where title = 'Encuesta alumnos curso Alfabetización IA EsencIA'
    and cohort_id = 'be2ad637-10b9-4896-9134-7a6bd7a36ec1'
  limit 1;

  if v_survey_id is not null then
    delete from public.survey_questions where survey_id = v_survey_id;

    insert into public.survey_questions (survey_id, order_index, section_title, question_text, question_type, options) values
      -- Organización y Metodología
      (v_survey_id, 1, 'Organización y Metodología', '¿Cómo calificarías la organización del Curso?', 'choice', '["Muy Buena", "Buena", "Regular", "Mala"]'::jsonb),
      (v_survey_id, 2, 'Organización y Metodología', '¿Te resultó fácil acceder al material y recursos digitales?', 'choice', '["Si", "No"]'::jsonb),
      (v_survey_id, 3, 'Organización y Metodología', '¿Fue adecuada la combinación de clases en vivo y material asincrónico?', 'choice', '["Si", "No"]'::jsonb),
      (v_survey_id, 4, 'Organización y Metodología', '¿De qué manera se contactó el profesor con vos?', 'choice', '["Email", "Whatsapp", "Mensajes en Campus"]'::jsonb),
      -- Habilidad y capacidad de respuesta del instructor (8 filas de la cuadrícula)
      (v_survey_id, 5, 'Organización y Metodología — Habilidad y capacidad de respuesta del instructor', 'Se comunicó antes del inicio del curso con claridad', 'choice', '["Muy insatisfecho", "Insatisfecho", "Satisfecho", "Muy satisfecho"]'::jsonb),
      (v_survey_id, 6, 'Organización y Metodología — Habilidad y capacidad de respuesta del instructor', 'Sus presentaciones fueron claras y organizadas', 'choice', '["Muy insatisfecho", "Insatisfecho", "Satisfecho", "Muy satisfecho"]'::jsonb),
      (v_survey_id, 7, 'Organización y Metodología — Habilidad y capacidad de respuesta del instructor', 'Estimuló el interés de los alumnos', 'choice', '["Muy insatisfecho", "Insatisfecho", "Satisfecho", "Muy satisfecho"]'::jsonb),
      (v_survey_id, 8, 'Organización y Metodología — Habilidad y capacidad de respuesta del instructor', 'Utilizó el tiempo eficazmente', 'choice', '["Muy insatisfecho", "Insatisfecho", "Satisfecho", "Muy satisfecho"]'::jsonb),
      (v_survey_id, 9, 'Organización y Metodología — Habilidad y capacidad de respuesta del instructor', 'Estuvo disponible y brindó ayuda', 'choice', '["Muy insatisfecho", "Insatisfecho", "Satisfecho", "Muy satisfecho"]'::jsonb),
      (v_survey_id, 10, 'Organización y Metodología — Habilidad y capacidad de respuesta del instructor', 'Calificó rápido y con devoluciones útiles', 'choice', '["Muy insatisfecho", "Insatisfecho", "Satisfecho", "Muy satisfecho"]'::jsonb),
      (v_survey_id, 11, 'Organización y Metodología — Habilidad y capacidad de respuesta del instructor', 'El Profesor estuvo presente incluso desde antes del inicio', 'choice', '["Muy insatisfecho", "Insatisfecho", "Satisfecho", "Muy satisfecho"]'::jsonb),
      (v_survey_id, 12, 'Organización y Metodología — Habilidad y capacidad de respuesta del instructor', 'Explicó con eficacia', 'choice', '["Muy insatisfecho", "Insatisfecho", "Satisfecho", "Muy satisfecho"]'::jsonb),
      -- Contenidos y experiencia
      (v_survey_id, 13, 'Contenidos y experiencia', '¿Los contenidos te ayudaron a comprender los principios y aplicaciones de la IA?', 'choice', '["Si", "No"]'::jsonb),
      (v_survey_id, 14, 'Contenidos y experiencia', '¿Qué tema te resultó más útil/interesante?', 'text', null),
      (v_survey_id, 15, 'Contenidos y experiencia', '¿Te resultó útil el MentorIA (tutor IA)?', 'choice', '["Si", "No"]'::jsonb),
      (v_survey_id, 16, 'Contenidos y experiencia', '¿Por qué? (sobre MentorIA)', 'text', null),
      -- Brecha digital y acceso
      (v_survey_id, 17, 'Brecha digital y acceso', 'Antes del curso, ¿sentías que había información sobre IA a la que no podías acceder?', 'choice', '["Si", "No"]'::jsonb),
      (v_survey_id, 18, 'Brecha digital y acceso', '¿Crees que el curso ayudó a disminuir esa brecha de conocimiento en tecnología e IA?', 'choice', '["Si", "No"]'::jsonb),
      (v_survey_id, 19, 'Brecha digital y acceso', '¿Qué obstáculos encontraste para aprender sobre IA fuera del curso?', 'choice', '["Conectividad (Computadora, Internet)", "Recursos (materiales y herramientas digitales)", "Falta de oferta de cursos", "El costo de los cursos existentes en el mercado"]'::jsonb),
      -- Aplicación e impacto
      (v_survey_id, 20, 'Aplicación e impacto', '¿Podés aplicar lo aprendido en tu trabajo, familia o comunidad? (Escala 1 a 5, donde 5 es el máximo y 1 el mínimo)', 'rating', null),
      (v_survey_id, 21, 'Aplicación e impacto', '¿Notaste cambios en tu confianza digital desde que iniciaste el curso?', 'choice', '["Si", "No"]'::jsonb),
      (v_survey_id, 22, 'Aplicación e impacto', '¿Compartiste conocimientos de IA con otras personas?', 'choice', '["Si", "No"]'::jsonb),
      -- Evaluaciones y Desafíos
      (v_survey_id, 23, 'Evaluaciones y Desafíos', '¿Las evaluaciones te parecieron útiles para medir tu aprendizaje?', 'choice', '["Si", "No"]'::jsonb),
      (v_survey_id, 24, 'Evaluaciones y Desafíos', '¿El desafío final fue relevante y alcanzable para vos?', 'choice', '["Si", "No"]'::jsonb),
      -- Opinión sobre oferta educativa del Gobierno de la Provincia
      (v_survey_id, 25, 'Opinión sobre oferta educativa del Gobierno de la Provincia', '¿Te gustaría participar en cursos de nivel avanzado o especializaciones en IA?', 'choice', '["Si", "No"]'::jsonb),
      (v_survey_id, 26, 'Opinión sobre oferta educativa del Gobierno de la Provincia', '¿Qué temas adicionales te interesarían?', 'choice', '["Robótica", "Análisis de Datos", "Programación", "Uso de IA en actividades de Producción de San Juan", "Otros"]'::jsonb),
      (v_survey_id, 27, 'Opinión sobre oferta educativa del Gobierno de la Provincia', '¿Considerás importante que el Gobierno siga promoviendo instancias de formación digital y tecnológica?', 'choice', '["Si", "NO"]'::jsonb),
      (v_survey_id, 28, 'Opinión sobre oferta educativa del Gobierno de la Provincia', '¿Por qué? (sobre formación digital y tecnológica)', 'text', null),
      -- Participación y comunidad
      (v_survey_id, 29, 'Participación y comunidad', '¿Pudiste participar activamente en los foros y grupos colaborativos durante el curso?', 'choice', '["Si", "No"]'::jsonb),
      (v_survey_id, 30, 'Participación y comunidad', '¿Qué acciones sugerirías para que más personas accedan a cursos como éste en la provincia?', 'text', null),
      -- Satisfacción general
      (v_survey_id, 31, 'Satisfacción general', '¿Recomendarías el curso a otros?', 'choice', '["Si", "No"]'::jsonb),
      (v_survey_id, 32, 'Satisfacción general', '¿Qué valor estimás que tuvo el curso para tu crecimiento profesional? (1 a 5)', 'rating', null),
      -- Comentario general y propuestas
      (v_survey_id, 33, 'Comentario general y propuestas', 'Espacio abierto para que expreses tu inquietud, experiencia personal o propuesta sobre cómo continuar aprendiendo IA en San Juan.', 'text', null);
  end if;
end;
$$;
