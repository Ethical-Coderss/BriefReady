import { generateJSON } from '../ai/gemini';
import { env } from '../config/env';
import { knowledgeForCategory } from '../knowledge';
import { conversationForPrompt, systemPrompt } from '../prompts/systemPrompt';
import { briefSchema, type ProjectBrief } from '../schemas/brief.schema';
import type { ProjectSession, Requirement } from '../schemas/project.schema';
import { latestAnswers } from '../utils/answers';
import { alreadyProvided, knownCorpus, tooSimilar } from '../utils/coverage';
import { isClientLanguage } from '../utils/clientLanguage';
import { isHedged, sentences } from '../utils/text';
import { makeQuestionId } from '../utils/questionIds';
import { KNOWLEDGE_FALLBACK_NOTICE, withProcessingNotice } from '../utils/processingNotice';
import { evidenceText } from './evidence';
import { allRequirements } from './requirementExtractor';

function describe(requirement: Requirement): string {
  const value = requirement.value ?? requirement.note ?? 'not yet specified';
  const quotation = evidenceText(requirement.evidence);
  const evidence = quotation ? ` (evidence: "${quotation}")` : '';
  return `${requirement.label}: ${value}${evidence}`;
}

function unique(items: string[]): string[] {
  const seen = new Set<string>();
  const result: string[] = [];
  for (const item of items) {
    const cleaned = item.trim();
    const key = cleaned.toLowerCase();
    if (!cleaned || seen.has(key)) continue;
    seen.add(key);
    result.push(cleaned);
  }
  return result;
}

function asProposal(item: string): string {
  const stripped = item
    .replace(/^(proposed\s*[—:-]\s*)/i, '')
    .replace(/\b(the client (has )?approved|agreed by the client|the client decided|client approval)\b/gi, 'still to be confirmed');
  return `Proposed — not yet agreed: ${stripped}`;
}

function asSuggestion(item: string): string {
  if (/^(consider defining:|ai suggestion\s*[—:-])/i.test(item)) return item;
  return `AI suggestion — ${item}`;
}

function asRisk(item: string): string {
  if (/^possible risk\s*[—:-]/i.test(item)) return item;
  return `Possible risk — ${item}`;
}

/** Facts come only from stored requirements, never from the model's imagination. */
function buildFactBrief(session: ProjectSession): ProjectBrief {
  const requirements = session.requirements;
  const all = requirements ? allRequirements(requirements) : [];
  const contradictions = requirements?.contradictions ?? [];
  const blocked = (item: Requirement): boolean => {
    const quote = evidenceText(item.evidence).toLowerCase();
    return contradictions.some((conflict) => {
      if (conflict.resolution !== 'unresolved' || conflict.certainty !== 'definite') return false;
      const first = conflict.firstQuotation.toLowerCase();
      const second = conflict.secondQuotation.toLowerCase();
      if (quote && (quote.includes(first) || first.includes(quote) || quote.includes(second) || second.includes(quote))) return true;
      if (conflict.category === 'Budget' && item.key === 'budget') return true;
      if (conflict.category === 'Deadline' && item.key === 'timeline') return true;
      if (conflict.category === 'Constraints' && item.key === 'constraints') return true;
      return false;
    });
  };
  const scoped = all.filter((item) => item.key !== 'deliverables');
  const confirmed = scoped.filter((item) => item.status === 'confirmed' && !blocked(item));
  const unclear = scoped.filter((item) => item.status === 'unclear' || (item.status === 'confirmed' && blocked(item)));
  const missing = scoped.filter((item) => item.status === 'missing');

  const knowledge = knowledgeForCategory(session.classification?.category ?? 'custom');
  const answers = latestAnswers(session.answers);
  const answered = new Set(answers.map((turn) => turn.questionId));
  const unansweredAsked = session.askedQuestions
    .filter((question) => !answered.has(question.id))
    .map((question) => question.text);

  const corpus = knownCorpus(session.originalRequest, answers);
  const asked = new Set(session.askedQuestions.map((question) => question.id));
  const unasked = knowledge.questionCategories
    .flatMap((group) => group.questions.map((question) => ({
      id: makeQuestionId(group.name, question.text),
      text: question.text
    })))
    .filter((question) => !asked.has(question.id))
    .filter((question) => isClientLanguage(question.text))
    .filter((question) => !alreadyProvided(question.text, corpus))
    .map((question) => question.text)
    .filter((text) => !unansweredAsked.some((existing) => tooSimilar(existing, text)));

  const conflictQuestions = contradictions
    .filter((conflict) => conflict.resolution === 'unresolved')
    .map((conflict) => conflict.question);
  const remainingQuestions = unique([...conflictQuestions, ...unansweredAsked, ...unasked]).slice(0, Math.max(8, unansweredAsked.length));

  const label = knowledge.label;
  const overviewParts = [
    `Project type: ${label}.`,
    requirements?.objective.status === 'confirmed' && requirements.objective.value
      ? `Client's stated objective: ${requirements.objective.value}`
      : 'Objective not yet confirmed.',
    confirmed.length > 0
      ? `Confirmed topics: ${unique(confirmed.map((item) => item.label)).slice(0, 5).join(', ')}.`
      : ''
  ].filter(Boolean);

  const risks = [
    ...(requirements?.budget.status !== 'confirmed' ? ['Budget is unconfirmed, so scope may exceed expectations.'] : []),
    ...(requirements?.timeline.status !== 'confirmed' ? ['Timeline is unconfirmed, so the delivery date may be unrealistic.'] : []),
    ...knowledge.dependencies.slice(0, 3)
  ].map(asRisk);

  const substantive = confirmed.filter((item) => !item.key.startsWith('from_answer_'));
  const criteriaSource = (substantive.length > 0 ? substantive : confirmed).slice(0, 5);

  return briefSchema.parse({
    overview: overviewParts.join(' '),
    confirmedRequirements: unique(confirmed.map(describe)),
    unclearRequirements: unique(unclear.map(describe)),
    missingRequirements: unique(missing.map(describe)),
    deliverables: requirements?.deliverables.status === 'confirmed'
      ? [describe(requirements.deliverables)]
      : ['Deliverables not yet confirmed with the client.'],
    acceptanceCriteria: criteriaSource.map((item) => asProposal(`check that ${item.label} matches "${item.value ?? ''}".`)),
    remainingQuestions,
    risks: unique(risks),
    suggestions: unique(knowledge.commonMissingRequirements.map((gap) => `Consider defining: ${gap}.`)),
    conflicts: unique((requirements?.conflicts ?? []).map((conflict) =>
      `${conflict.label}: ${conflict.statements.map((statement) => `"${statement}"`).join(' vs ')}`
    )),
    contradictions: unique(contradictions.map((conflict) =>
      `${conflict.certainty === 'definite' ? 'Conflict' : 'Possible tension'} (${conflict.severity}, ${conflict.resolution}): ${conflict.description} "${conflict.firstQuotation}" vs "${conflict.secondQuotation}". ${conflict.explanation} Ask: ${conflict.question}`
    )),
    vagueWording: unique([
      ...sentences(session.originalRequest).filter((sentence) => isHedged(sentence)),
      ...answers.map((turn) => turn.answer.trim()).filter((answer) => isHedged(answer))
    ])
  });
}

export async function generateBrief(session: ProjectSession): Promise<ProjectBrief> {
  const current: ProjectSession = { ...session, answers: latestAnswers(session.answers) };
  const facts = buildFactBrief(current);
  if (env.mockMode) return facts;

  try {
    const raw = await generateJSON<unknown>(
      systemPrompt('brief'),
      `Client request:\n"""${current.originalRequest}"""\n\nAnalysis:\n${JSON.stringify({
        classification: current.classification,
        requirements: current.requirements
      })}\n\nConversation:\n${conversationForPrompt(current.askedQuestions, current.answers)}\n\nGenerate the brief JSON. Do not add client facts. Do not treat unanswered questions as resolved. Do not claim the client approved anything.`
    );
    const ai = briefSchema.parse(raw);
    return briefSchema.parse({
      ...facts,
      acceptanceCriteria: ai.acceptanceCriteria.length
        ? unique(ai.acceptanceCriteria.map(asProposal)).slice(0, 8)
        : facts.acceptanceCriteria,
      risks: unique([...facts.risks, ...ai.risks.map(asRisk)]).slice(0, 10),
      suggestions: unique([...facts.suggestions, ...ai.suggestions.map(asSuggestion)]).slice(0, 12),
      remainingQuestions: facts.remainingQuestions
    });
  } catch (error) {
    console.error('[briefready] brief generation failed, returning fact-only brief:', error instanceof Error ? error.message : error);
    return withProcessingNotice(facts, KNOWLEDGE_FALLBACK_NOTICE);
  }
}
