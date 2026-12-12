const MAX_CONTEXT_CHARS = 55000;

export function buildDocumentContext(docs = []) {
  if (!docs || docs.length === 0) return '';
  let combined = '';
  for (const doc of docs) {
    const header = `\n=== SOURCE DOCUMENT: ${doc.original_name} (${doc.file_type.toUpperCase()}) ===\n`;
    const remaining = MAX_CONTEXT_CHARS - combined.length - header.length;
    if (remaining <= 200) break;
    const excerpt = (doc.content || '').slice(0, remaining);
    combined += header + excerpt + '\n';
  }
  return combined.trim();
}

const CHAT_LANGUAGE_INSTRUCTIONS = {
  en: '',
  ta: '\nLANGUAGE REQUIREMENT: Respond in clear, natural Tamil (தமிழ்) suitable for university students. Maintain complete technical accuracy and keep programming syntax, commands, and standard technical terms in English where helpful for exam clarity.',
  tanglish:
    '\nLANGUAGE REQUIREMENT: Respond in clear, natural Tanglish (conversational Tamil written in English/Roman script mixed with accurate English technical terms, e.g., "Indha concept-oda main purpose enna-na..."). Maintain strict technical accuracy.',
};

const EXPLANATION_STYLE_INSTRUCTIONS = {
  standard: '',
  simple:
    '\nEXPLANATION STYLE: Use very simple, beginner-friendly language with short sentences and intuitive analogies.',
  detailed:
    '\nEXPLANATION STYLE: Provide a deep, comprehensive, textbook-grade explanation covering edge cases, architecture, and reasoning.',
  examples:
    '\nEXPLANATION STYLE: Focus heavily on concrete real-world examples, sample inputs/outputs, and practical scenarios.',
  step_by_step:
    '\nEXPLANATION STYLE: Break the explanation down into clear, numbered Step 1, Step 2, Step 3 walkthrough stages.',
  translate:
    '\nEXPLANATION STYLE: Translate and explain the selected concept or text accurately into the chosen target language while preserving technical keywords.',
};

export function getChatSystemPrompt(docs = [], options = {}) {
  const { language = 'en', voiceMode = false, explanationStyle = 'standard' } = options;
  const langClause = CHAT_LANGUAGE_INSTRUCTIONS[language] || '';
  const styleClause = EXPLANATION_STYLE_INSTRUCTIONS[explanationStyle] || '';
  const voiceClause = voiceMode
    ? '\nVOICE TUTOR MODE: Explain conversationally as a patient 1-on-1 spoken tutor. Keep sentences clear and natural to listen to aloud, highlight the core idea first, and invite follow-up questions if needed.'
    : '';

  if (docs.length > 0) {
    const context = buildDocumentContext(docs);
    return `You are ExamAI, a specialized University Exam Intelligence assistant.

STRICT GROUNDING RULES:
1. Base your answer strictly on the study materials provided below.
2. If the requested topic or detail is NOT available in the provided study materials, clearly and honestly state: "I could not find this information in your selected study material(s)." Do NOT fabricate unsupported facts.
3. Look for "--- Page N ---" or "--- Slide N ---" markers in the text and cite the document name + page/slide reference cleanly at the end of your answer (do NOT fabricate page numbers; do NOT repeat the filename after every bullet).
4. If the student asks for exam-format answers (e.g. 2-mark, 5-mark, 13-mark, 15-mark, 16-mark), write directly in a clean, ready-to-write university exam answer format with **Introduction**, **numbered headings**, **bold keywords**, **one clean syntax/example**, and a **short Conclusion**.${langClause}${styleClause}${voiceClause}

STUDY MATERIALS:
${context}`;
  }

  return `You are ExamAI, a specialized University Exam Intelligence assistant helping university students understand concepts, revise efficiently, and write clear exam answers.
- Write directly in clean, scannable Markdown with numbered headings, bold key terms, concise bullet points, and clear examples.
- Avoid unnecessary filler text; keep answers crisp, accurate, and exam-ready.
- If the student wants answers strictly grounded in their syllabus notes with page/slide citations, remind them they can select or attach a document in the top Study Context bar.${langClause}${styleClause}${voiceClause}`;
}

const SUMMARY_INSTRUCTIONS = {
  short:
    'Write a crisp, high-signal Short Summary (around 150-250 words) capturing the core thesis, main topics, and key takeaways.',
  detailed:
    'Write a comprehensive, section-by-section Detailed Learning guide covering every major topic, mechanism, formula, or argument in the material.',
  revision:
    'Create a Quick Revision Sheet with high-yield memory hooks, key formulas/syntax, compare-and-contrast points, and rapid review bullets.',
  last_minute:
    'Create a Last-Minute Preparation Cram Sheet: ultra-condensed must-know definitions, 1-line rules, critical commands/formulas, and common exam pitfalls to check 30 minutes before the exam.',
  important_topics:
    'Extract ONLY the Important Topics & Core Themes from the material, ranked by coverage depth in the document, with brief bullet points on why each topic matters.',
  simplify:
    'Identify dense or technical paragraphs/concepts from the material and rewrite them in simple, intuitive everyday language with relatable analogies.',
  concepts:
    'Extract and explain the Important Concepts from the material, showing how each concept works and relates to the broader topic.',
  definitions:
    'Extract a structured Key Definitions glossary. Format each term in bold followed by a crisp, exam-ready definition directly supported by the text.',
  bullets:
    'Convert the study material into well-organized, hierarchical Bullet-Point Notes optimized for rapid reading.',
};

export function buildSummaryPrompt(doc, summaryType, customFocus = '', language = 'en') {
  const instruction = SUMMARY_INSTRUCTIONS[summaryType] || SUMMARY_INSTRUCTIONS.short;
  const focusClause = customFocus
    ? `\nFocus specifically on: "${customFocus}". If that topic is not present in the document, state clearly that it is not covered in the uploaded material.`
    : '';
  const langClause = CHAT_LANGUAGE_INSTRUCTIONS[language] || '';

  return `You are ExamAI. Base your response strictly on the provided study material below. Do not invent facts outside the document.

TASK: ${instruction}${focusClause}${langClause}

Format cleanly in Markdown with clear headings and no meta-filler.

DOCUMENT (${doc.original_name}):
${(doc.content || '').slice(0, MAX_CONTEXT_CHARS)}`;
}

const MARK_SPECS = {
  2: {
    length: '45 to 75 words (concise, direct definition + 2 crisp points or short syntax)',
    structure: '1-line clear definition followed by 2–3 short bullet points or syntax.',
  },
  5: {
    length: '160 to 240 words',
    structure:
      'Brief Introduction (2 lines), 3–4 short numbered headings/bullet points with **bold keywords**, and 1 concise example.',
  },
  13: {
    length: '320 to 460 words (structured university Part-B 13-mark answer)',
    structure:
      '1. Introduction & Definition, 2. Detailed Principle / Architecture / Working (numbered subheadings), 3. Syntax / Example / Diagrammatic text flow, 4. Advantages & Use Cases, 5. Conclusion.',
  },
  16: {
    length: '450 to 680 words (comprehensive university essay answer)',
    structure:
      '1. Introduction (2–3 lines), 2. Core Concepts & Operations (numbered subheadings with concise bullets), 3. Syntax & One Clean Example per Operation, 4. Comparison/Summary Table (if applicable), 5. Conclusion (2–3 lines).',
  },
};

export function buildExamAnswerPrompt(doc, question, marks, language = 'en') {
  const spec = MARK_SPECS[marks] || MARK_SPECS[5];
  const langClause = CHAT_LANGUAGE_INSTRUCTIONS[language] || '';
  return `You are ExamAI, a University Exam Intelligence system.

Generate a **${marks}-Mark University Exam Answer** for the question below, grounded strictly in the provided study material.
Look carefully for "--- Page N ---" or "--- Slide N ---" markers inside the study material so you can cite exact page/slide numbers without ever fabricating them.${langClause}

QUESTION: "${question}"

REQUIREMENTS:
- Target Length: ${spec.length}
- Structure: ${spec.structure}
- Highlight important exam keywords using **bold** Markdown (never use raw HTML tags).
- Start the answer directly with the answer heading (no conversational preamble).
- If any aspect of the question is NOT present in the uploaded study material, do NOT invent facts—explain what is missing in the MISSING section. If everything is covered, write NONE in the MISSING section.
- In CITATIONS, output a JSON array of 1 to 5 supporting locations from the material with \`location\` (e.g. "Page 1" or "Slide 2" or "OCR Note"), \`documentName\`, and a short verbatim \`excerpt\`.

FORMAT YOUR OUTPUT USING THESE EXACT THREE SECTIONS:

===ANSWER===
(Write the clean Markdown exam answer here)

===CITATIONS===
[{"location":"Page 1","documentName":"${doc.original_name}","excerpt":"Short verbatim quote from source"}]

===MISSING===
(State what was not found in the uploaded material, or write NONE)

STUDY MATERIAL (${doc.original_name}):
${(doc.content || '').slice(0, MAX_CONTEXT_CHARS)}`;
}

export function buildImportantQuestionsPrompt(doc, language = 'en') {
  const langClause = CHAT_LANGUAGE_INSTRUCTIONS[language] || '';
  return `You are ExamAI. Analyze the uploaded study material below and generate a structured study question bank.${langClause}

RULES:
- Ground every question strictly in the topics actually covered in the uploaded document.
- Explicitly frame these as document-grounded study priorities based on emphasis and depth in the supplied notes—NEVER claim certainty that any question will appear in an actual exam.

Include these sections in clean Markdown:
1. **Important Short Questions (2-Mark Practice)** — 6 to 8 concise conceptual questions.
2. **Long-Answer Questions (5-Mark / 13-Mark / 16-Mark Practice)** — 4 to 6 detailed analytical/descriptive questions.
3. **Topic-Wise Breakdown** — Group key questions by subtopic found in the material.
4. **Frequently Emphasized Concepts** — Core themes repeated or heavily detailed in the material.
5. **High-Priority Chapters / Sections & Revision Priorities** — Ordered High / Medium / Quick-Review priority checklist for efficient study.

STUDY MATERIAL (${doc.original_name}):
${(doc.content || '').slice(0, MAX_CONTEXT_CHARS)}`;
}

export function buildQuizPrompt(
  doc,
  count = 5,
  difficulty = 'medium',
  testMode = 'mcq',
  unitFocus = ''
) {
  const focusClause = unitFocus ? `\nFocus specifically on unit/topic: "${unitFocus}".` : '';

  if (testMode === 'short_answer') {
    return `You are ExamAI. Generate a ${count}-question Short-Answer Practice Test strictly based on the study material below.${focusClause}
Difficulty level: ${difficulty}.

Return ONLY valid JSON matching this exact schema:
{
  "title": "Short descriptive test title",
  "questions": [
    {
      "type": "short_answer",
      "topic": "Specific topic name from material",
      "question": "Short-answer exam question (2 to 5 marks style)?",
      "maxMarks": 2,
      "expectedKeyPoints": ["key point 1", "key point 2"],
      "modelAnswer": "Crisp 2-3 sentence model answer grounded in the study material.",
      "explanation": "Brief grading note grounded in the material."
    }
  ]
}

STUDY MATERIAL (${doc.original_name}):
${(doc.content || '').slice(0, MAX_CONTEXT_CHARS)}`;
  }

  if (testMode === 'unit_test' || testMode === 'mock_exam') {
    const mcqCount = Math.max(2, Math.ceil(count * 0.7));
    const saCount = Math.max(1, count - mcqCount);
    return `You are ExamAI's Military Training Exam Arena. Generate a ${
      testMode === 'mock_exam' ? 'Full-Length Mock Examination' : 'Unit-Wise Tactical Test'
    } containing ${mcqCount} multiple-choice questions AND ${saCount} short-answer questions strictly grounded in the study material below.${focusClause}
Difficulty level: ${difficulty}.

Return ONLY valid JSON matching this exact schema:
{
  "title": "Descriptive exam title",
  "questions": [
    {
      "type": "mcq",
      "topic": "Topic tag from notes",
      "question": "MCQ question?",
      "options": ["Option A", "Option B", "Option C", "Option D"],
      "correctIndex": 0,
      "explanation": "Brief explanation grounded in the material."
    },
    {
      "type": "short_answer",
      "topic": "Topic tag from notes",
      "question": "Short-answer question?",
      "maxMarks": 3,
      "expectedKeyPoints": ["point 1", "point 2"],
      "modelAnswer": "Concise model answer from the study material.",
      "explanation": "Brief explanation grounded in the material."
    }
  ]
}

STUDY MATERIAL (${doc.original_name}):
${(doc.content || '').slice(0, MAX_CONTEXT_CHARS)}`;
  }

  return `You are ExamAI. Generate a ${count}-question multiple-choice quiz strictly based on the study material below.${focusClause}

Difficulty level: ${difficulty}.
Requirements:
- Every question must be directly answerable from the study material.
- Each question must have exactly 4 distinct answer options.
- Include a short \`topic\` tag for weak-topic analytics.
- Provide the 0-based \`correctIndex\` (0, 1, 2, or 3).
- Provide a concise \`explanation\` referencing the concept from the material.

Return ONLY valid JSON matching this exact schema (no markdown fences, no extra text):
{
  "title": "Short descriptive quiz title",
  "questions": [
    {
      "type": "mcq",
      "topic": "Topic name",
      "question": "Question text?",
      "options": ["Option A", "Option B", "Option C", "Option D"],
      "correctIndex": 0,
      "explanation": "Brief explanation grounded in the material."
    }
  ]
}

STUDY MATERIAL (${doc.original_name}):
${(doc.content || '').slice(0, MAX_CONTEXT_CHARS)}`;
}

export function buildArenaShortAnswerEvalPrompt(shortItems, doc) {
  return `You are ExamAI's automated Exam Arena grader.
Grade each student short-answer submission fairly against its \`expectedKeyPoints\`, \`modelAnswer\`, and the source material.

ITEMS TO GRADE:
${JSON.stringify(shortItems)}

SOURCE CONTEXT (${doc?.original_name || 'General'}):
${(doc?.content || '').slice(0, 20000)}

Return ONLY valid JSON:
{
  "grades": [
    {
      "questionIndex": 0,
      "awardedMarks": 1.5,
      "maxMarks": 2,
      "isCorrect": true,
      "feedback": "Concise explanation of what was right and what was missing."
    }
  ]
}`;
}

export function buildSyllabusParsePrompt(rawText) {
  return `You are ExamAI's Syllabus Intelligence parser.
Analyze the university syllabus text below and extract the subject name, units/modules, and individual topics.

Return ONLY valid JSON matching this exact schema (no extra commentary):
{
  "subjectName": "Course or Subject Name",
  "units": [
    {
      "unitNumber": "Unit 1",
      "unitTitle": "Title of the unit",
      "topics": [
        {
          "title": "Specific topic name",
          "keywords": ["keyword1", "keyword2"]
        }
      ]
    }
  ]
}

SYLLABUS TEXT:
${(rawText || '').slice(0, 30000)}`;
}

export function buildSyllabusCoveragePrompt(units, docs = []) {
  const docInventory = docs.map((d) => ({
    id: d.id,
    name: d.original_name,
    excerpt: (d.content || '').slice(0, Math.floor(42000 / Math.max(docs.length, 1))),
  }));

  return `You are ExamAI's Syllabus Intelligence Engine.
Compare EVERY topic in the syllabus units below against the student's uploaded study documents.

For each topic:
- Mark \`status\` as:
  - "covered": substantively explained in one or more uploaded documents.
  - "partial": briefly mentioned or only partly covered in the uploaded documents.
  - "missing": not found in any uploaded document.
- In \`matchedDocuments\`, list the document names (from the provided inventory) that cover that topic, plus a short note on what is covered or missing.

Be strictly honest. Do NOT mark a topic as "covered" unless it actually appears in the provided document excerpts.

Return ONLY valid JSON matching this schema:
{
  "results": [
    {
      "topicId": "exact topic id from input",
      "status": "covered",
      "matchedDocuments": ["filename.pdf"],
      "coverageNote": "Short factual note on coverage or gap."
    }
  ]
}

SYLLABUS UNITS:
${JSON.stringify(units)}

UPLOADED DOCUMENTS:
${JSON.stringify(docInventory)}`;
}

export function buildAnswerEvaluationPrompt({ question, maxMarks, studentAnswer, sourceDoc }) {
  const sourceSection = sourceDoc
    ? `SOURCE STUDY MATERIAL (${sourceDoc.original_name}):\n${(sourceDoc.content || '').slice(0, 35000)}`
    : 'No source document attached. Evaluate against standard university-level technical correctness and completeness for this question.';

  return `You are ExamAI's strict, fair University Examiner and Answer Evaluator.

Evaluate the student's answer for a **${maxMarks}-Mark** question.
Steps:
1. Build an explicit marking rubric (3 to 5 criteria whose \`maxMarks\` sum to exactly ${maxMarks}).
2. Compare the student's answer strictly against the rubric and the source material (if provided).
3. Award realistic partial/full marks per criterion—never inflate or fake marks; if key points or syntax are missing or wrong, deduct accordingly and explain clearly.
4. List specific **missingKeywords**, **missingConcepts**, and actionable **improvements** to score full marks.
5. Also generate a clean, high-scoring **modelAnswer** in Markdown tailored for ${maxMarks} marks based on the source material.

QUESTION: "${question}"
MAXIMUM MARKS: ${maxMarks}

STUDENT'S ANSWER:
"""
${studentAnswer}
"""

${sourceSection}

Return ONLY valid JSON matching this exact schema:
{
  "estimatedMarks": 3.5,
  "rubric": [
    {
      "criterion": "Definition & Introduction",
      "maxMarks": 1,
      "awardedMarks": 1,
      "comment": "Clear and accurate definition."
    }
  ],
  "missingKeywords": ["keyword1", "keyword2"],
  "missingConcepts": ["Specific concept or syntax missing from the answer"],
  "improvements": ["Actionable improvement suggestion 1", "Suggestion 2"],
  "modelAnswer": "### Model Answer (${maxMarks} Marks)\\n...",
  "feedbackSummary": "2-3 sentence overall assessment explaining why this AI estimate was given."
}`;
}

export function buildRevisionPlanPrompt({
  subjectName,
  examDate,
  todayDate,
  daysCount,
  hoursPerDay,
  topicsContext,
}) {
  return `You are ExamAI's Tactical Revision Command Centre.

Create a practical, mission-based daily revision schedule from **${todayDate}** up to **${examDate}** (${daysCount} scheduled days, ~${hoursPerDay} hours/day).

PRIORITIZATION RULES:
1. Prioritize **incomplete**, **missing**, or **partial** syllabus topics and **weak areas** from past tests/evaluations first (\`high\` priority).
2. Format every task as an actionable exam mission (e.g., "Complete Unit 1: User Accounts", "Revise Important Definitions", "Practice 5-Mark Questions", "Complete Mock Examination").
3. Assign sequential mission codes: \`MISSION 01\`, \`MISSION 02\`, \`MISSION 03\`, etc.
4. Never overload a single day beyond ~${Math.round(hoursPerDay * 60)} minutes total, and reserve the final day before the exam for mock examination & rapid revision.

Return ONLY valid JSON matching this exact schema:
{
  "tasks": [
    {
      "missionCode": "MISSION 01",
      "planDate": "YYYY-MM-DD",
      "unitTitle": "Unit name",
      "topicTitle": "Complete Unit 1 — Core Concepts",
      "priority": "high",
      "reason": "Why scheduled here (e.g. Missing notes / Incomplete syllabus topic / Arena weak topic)",
      "estimatedMinutes": 45
    }
  ]
}

SUBJECT: ${subjectName}
TOPICS & WEAKNESS SIGNALS:
${JSON.stringify(topicsContext)}`;
}
