import type { QuickEntryDraftCandidate, QuickEntryParseInput, QuickEntryParseResult } from '../domain/quickEntry';
import { parseQuickEntryWithAi } from './aiStructuredParser';
import { parseQuickEntryByRule } from './quickEntryRuleParser';
import { normalizeAndValidateQuickEntry } from './quickEntryValidator';

export interface QuickEntryServiceOptions {
  aiParser?: (input: QuickEntryParseInput) => Promise<QuickEntryDraftCandidate>;
}

export async function parseQuickEntryText(input: QuickEntryParseInput, options: QuickEntryServiceOptions = {}): Promise<QuickEntryParseResult> {
  const ruleCandidate = parseQuickEntryByRule(input);
  const validation = normalizeAndValidateQuickEntry(ruleCandidate);
  const ruleResult = buildRuleResult(input.rawText, validation);
  const apiKey = input.modelConfig.apiKey?.trim();

  if (!apiKey || validation.missingFields.length === 0) return ruleResult;

  try {
    const aiCandidate = await (options.aiParser ?? parseQuickEntryWithAi)(input);
    const aiValidation = normalizeAndValidateQuickEntry(aiCandidate);
    return {
      rawText: input.rawText,
      parserMode: 'ai',
      draft: aiValidation.draft,
      missingFields: aiValidation.missingFields,
      warnings: ['已使用 AI 补全', ...aiValidation.warnings],
    };
  } catch (error) {
    return {
      ...ruleResult,
      warnings: ['AI 补全失败，已回退规则分析', ...validation.warnings],
      modelError: error instanceof Error ? error.message : 'AI 补全失败',
    };
  }
}

function buildRuleResult(rawText: string, validation: ReturnType<typeof normalizeAndValidateQuickEntry>): QuickEntryParseResult {
  return {
    rawText,
    parserMode: 'rule',
    draft: validation.draft,
    missingFields: validation.missingFields,
    warnings: ['当前使用规则分析', ...validation.warnings],
  };
}
