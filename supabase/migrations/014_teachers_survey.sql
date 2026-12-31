-- ============================================================================
-- Migration 014: Load Teachers Survey (Encuesta Profesores)
-- ============================================================================

do $$
declare
  v_survey_id uuid;
begin
  select id into v_survey_id
  from public.surveys
  where title = 'Encuesta Profesores - Eval Gestión y Curso IA Esencia'
    and cohort_id = 'be2ad637-10b9-4896-9134-7a6bd7a36ec1'
  limit 1;

  if v_survey_id is null then
    insert into public.surveys (
      course_id,
      cohort_id,
      title,
      description,
      target_role,
      is_anonymous,
      is_published
    ) values (
      'e4fb55b6-0a25-4582-b4a7-8453433f4ca4',
      'be2ad637-10b9-4896-9134-7a6bd7a36ec1',
      'Encuesta Profesores - Eval Gestión y Curso IA Esencia',
      'Estimado equipo, con el fin de mejorar los procesos de acompañamiento y la calidad del curso para futuras ediciones, les pedimos unos minutos para evaluar tanto la gestión de coordinación como el diseño pedagógico del curso. Sus respuestas son anónimas.',
      'profesor',
      true,
      false
    )
    returning id into v_survey_id;

    insert into public.survey_questions (survey_id, order_index, section_title, question_text, question_type, options) values
      -- Sección I
      (v_survey_id, 1, 'I. Evaluación de la Coordinación y Soporte', 'Calidad de los recursos facilitados: ¿Cómo evaluarías la utilidad y calidad de las herramientas digitales y materiales que el coordinador puso a tu disposición? (1 Insuficiente - 5 Excelente)', 'rating', null),
      (v_survey_id, 2, 'I. Evaluación de la Coordinación y Soporte', 'Gestión de la logística y planificación: ¿En qué medida la organización previa facilitó tu tarea docente? (1 Mala organización - 5 Excelente planificación)', 'rating', null),
      (v_survey_id, 3, 'I. Evaluación de la Coordinación y Soporte', 'Claridad en las consignas e instrucciones', 'choice', '["Siempre claras y precisas", "Mayormente claras, con alguna duda", "Confusas o contradictorias"]'::jsonb),
      (v_survey_id, 4, 'I. Evaluación de la Coordinación y Soporte', 'Fluidez de la comunicación: ¿Cómo calificarías la comunicación con el coordinador? (1 Muy lenta/ineficaz - 5 Muy fluida/eficaz)', 'rating', null),
      (v_survey_id, 5, 'I. Evaluación de la Coordinación y Soporte', 'Capacidad de respuesta ante problemas: Rapidez y efectividad de la solución brindada ante inconvenientes (1 Baja - 5 Alta)', 'rating', null),
      (v_survey_id, 6, 'I. Evaluación de la Coordinación y Soporte', 'Proactividad del coordinador: ¿Sentiste que el coordinador se anticipó a posibles problemas?', 'choice', '["Si, totalmente", "A veces", "No, fue reactivo", "No aplica"]'::jsonb),
      (v_survey_id, 7, 'I. Evaluación de la Coordinación y Soporte', 'Nivel de acompañamiento percibido', 'choice', '["Estuvo presente y disponible siempre", "Estuvo presente, pero a veces tardó", "Me sentí solo/a frente a los desafíos"]'::jsonb),
      (v_survey_id, 8, 'I. Evaluación de la Coordinación y Soporte', 'Apertura y Confianza: Grado en que te sentiste cómodo/a para plantear dudas sin temor (1 Poco cómodo/a - 5 Muy cómodo/a)', 'rating', null),
      (v_survey_id, 9, 'I. Evaluación de la Coordinación y Soporte', 'Lo más valioso (Fortalezas de la gestión): ¿Qué acción o recurso del coordinador te ayudó más?', 'text', null),
      (v_survey_id, 10, 'I. Evaluación de la Coordinación y Soporte', 'Oportunidades de mejora para el coordinador: ¿Qué cambiarías de la gestión para la próxima vez?', 'text', null),
      (v_survey_id, 11, 'I. Evaluación de la Coordinación y Soporte', '¿Estarías dispuesto a participar en otra cohorte como Formador IA Esencia?', 'choice', '["Si", "No"]'::jsonb),
      -- Sección II
      (v_survey_id, 12, 'II. Evaluación del Curso (Pedagogía y Tiempos)', 'Adecuación del nivel de complejidad (Contenidos IA) (1 Demasiado básico - 5 Demasiado complejo)', 'rating', null),
      (v_survey_id, 13, 'II. Evaluación del Curso (Pedagogía y Tiempos) — Calidad de los materiales didácticos facilitados por EIDOS', 'Presentaciones / Slides', 'choice', '["Excelente", "Bueno", "Regular", "A mejorar"]'::jsonb),
      (v_survey_id, 14, 'II. Evaluación del Curso (Pedagogía y Tiempos) — Calidad de los materiales didácticos facilitados por EIDOS', 'Ejercicios prácticos', 'choice', '["Excelente", "Bueno", "Regular", "A mejorar"]'::jsonb),
      (v_survey_id, 15, 'II. Evaluación del Curso (Pedagogía y Tiempos) — Calidad de los materiales didácticos facilitados por EIDOS', 'Bibliografía / Lecturas', 'choice', '["Excelente", "Bueno", "Regular", "A mejorar"]'::jsonb),
      (v_survey_id, 16, 'II. Evaluación del Curso (Pedagogía y Tiempos)', 'Engagement / Respuesta de los alumnos: ¿Qué temas generaron más interés y cuáles más resistencia?', 'text', null),
      (v_survey_id, 17, 'II. Evaluación del Curso (Pedagogía y Tiempos)', 'Secuencia lógica de los temas', 'choice', '["Si, progresión lógica correcta", "No, faltaban conceptos previos", "Tal vez, requiere ajustes menores"]'::jsonb),
      (v_survey_id, 18, 'II. Evaluación del Curso (Pedagogía y Tiempos)', 'Plataforma y entorno virtual: ¿La plataforma facilitó tu tarea? (1 Fue una barrera - 5 Facilitó todo)', 'rating', null),
      (v_survey_id, 19, 'II. Evaluación del Curso (Pedagogía y Tiempos)', 'Suficiencia del tiempo por clase', 'choice', '["El tiempo sobraba frecuentemente", "El tiempo fue justo pero suficiente", "Faltó tiempo sistemáticamente"]'::jsonb),
      (v_survey_id, 20, 'II. Evaluación del Curso (Pedagogía y Tiempos)', 'Balance Teoría vs. Práctica: ¿En qué nivel de Teoría o de Práctica considerás que el curso se encuentra? (1 Demasiada Teoría - 5 Demasiada Práctica)', 'rating', null),
      (v_survey_id, 21, 'II. Evaluación del Curso (Pedagogía y Tiempos) — Impresión del universo de alumnos participantes', 'Cantidad de Nativos Digitales', 'choice', '["Alta", "Medio", "Bajo"]'::jsonb),
      (v_survey_id, 22, 'II. Evaluación del Curso (Pedagogía y Tiempos) — Impresión del universo de alumnos participantes', 'Participación de los alumnos', 'choice', '["Alta", "Medio", "Bajo"]'::jsonb),
      (v_survey_id, 23, 'II. Evaluación del Curso (Pedagogía y Tiempos) — Impresión del universo de alumnos participantes', 'Conocimiento sobre IA', 'choice', '["Alta", "Medio", "Bajo"]'::jsonb),
      (v_survey_id, 24, 'II. Evaluación del Curso (Pedagogía y Tiempos)', 'Cambios estructurales sugeridos: Si pudieras cambiar una cosa del programa, horarios o plataforma, ¿qué sería?', 'text', null);
  end if;
end;
$$;
