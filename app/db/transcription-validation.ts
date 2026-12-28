import type { DeclaredFinancialSummary, FinancialSummarySources, SecondaryReport } from "../archive/types";
import { choice, date, object, parsePartialDate, publicUrl, reviewStamp, text } from "./validation";

const summaryFields = ["totalAssets", "totalLiabilities", "declaredNetWorth"] as const;

export function amount(value: unknown, path: string): string {
  const result = text(value, path);
  if (result.length > 128 || !/^-?(0|[1-9]\d*)\.\d{2}$/.test(result) || result === "-0.00") throw new Error(`${path} must be an exact decimal string with two decimal places`);
  return result;
}

export function summarySources(value: unknown): FinancialSummarySources {
  const sources = object(value, [...summaryFields], "sources");
  return Object.fromEntries(summaryFields.map(field => {
    const source = object(sources[field], ["sourceDocumentId", "location"], `sources.${field}`);
    return [field, { sourceDocumentId: text(source.sourceDocumentId, `${field}.sourceDocumentId`), location: text(source.location, `${field}.location`) }];
  })) as FinancialSummarySources;
}

export interface ReviewedSummary { review: ReturnType<typeof reviewStamp>; summary: Omit<DeclaredFinancialSummary, "reviewedAt"> }
export interface ReviewedReport { review: ReturnType<typeof reviewStamp>; report: Omit<SecondaryReport, "reviewedAt"> }

export function validateSummary(value: unknown): ReviewedSummary["summary"] {
  const row = object(value, ["id", "filingId", "sources", ...summaryFields, "currency"], "summary");
  return { id: text(row.id, "summary.id"), filingId: text(row.filingId, "summary.filingId"), sources: summarySources(row.sources), totalAssets: amount(row.totalAssets, "summary.totalAssets"), totalLiabilities: amount(row.totalLiabilities, "summary.totalLiabilities"), declaredNetWorth: amount(row.declaredNetWorth, "summary.declaredNetWorth"), currency: choice(row.currency, ["PHP"], "currency") };
}

export function validateReviewedSummary(value: unknown): ReviewedSummary {
  const row = object(value, ["review", "summary"], "transcription");
  return { review: reviewStamp(row.review), summary: validateSummary(row.summary) };
}

function validateReport(value: unknown): ReviewedReport["report"] {
  const row = object(value, ["id", "personId", "title", "url", "publisher", "publishedDate", "note"], "report");
  return { id: text(row.id, "report.id"), personId: text(row.personId, "report.personId"), title: text(row.title, "report.title"), url: publicUrl(row.url, "report.url"), publisher: text(row.publisher, "report.publisher"), publishedDate: date(row.publishedDate, "publishedDate"), note: text(row.note, "report.note") };
}

export function validateReviewedReport(value: unknown): ReviewedReport {
  const row = object(value, ["review", "report"], "related reporting"), checkedReview = reviewStamp(row.review), report = validateReport(row.report);
  if (report.publishedDate && report.publishedDate.value > checkedReview.reviewedAt) throw new Error("Report publication follows its review");
  return { review: checkedReview, report };
}
