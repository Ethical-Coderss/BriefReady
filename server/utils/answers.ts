import type { QATurn } from '../schemas/project.schema';

/** One current answer per question. Later records replace earlier ones. */
export function latestAnswers(answers: QATurn[]): QATurn[] {
  const byQuestion = new Map<string, QATurn>();
  for (const turn of answers) byQuestion.set(turn.questionId, turn);
  return [...byQuestion.values()];
}
