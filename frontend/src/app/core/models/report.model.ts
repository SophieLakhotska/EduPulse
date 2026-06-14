export type ChartType = 'bar' | 'pie' | 'donut' | 'heatmap' | 'line';

export interface SuggestedChart {
  type: ChartType;
  dataKey: string;
  reason: string;
}

export interface LlmInsights {
  summary: string;
  problems: string[];
  recommendations: string[];
  suggestedCharts: SuggestedChart[];
}

export interface TopicStat {
  topic: string;
  avgScorePct: number;
  isProblem?: boolean;
  isWeak?: boolean;
  assignmentCount: number;
}

export interface LaggingStudent {
  studentId: string;
  fullName: string;
  avgScorePct: number;
  missingPct: number;
}

export interface AssignmentStat {
  assignmentId: string;
  title: string;
  type: string;
  topic: string | null;
  avgScorePct: number;
  submissionCount: number;
  totalStudents: number;
}

export interface GroupReportData {
  groupId: string;
  groupName: string;
  studentCount: number;
  assignmentCount: number;
  avgScorePct: number;
  submissionRate: number;
  topics: TopicStat[];
  laggingStudents: LaggingStudent[];
  gradeDistribution: Array<{ bucket: string; count: number }>;
  assignmentStats: AssignmentStat[];
}

export interface GroupReport {
  id: string;
  groupId: string;
  generatedBy: string;
  paramsHash: string;
  reportData: GroupReportData;
  llmResponse: LlmInsights | null;
  createdAt: string;
  cacheHit?: boolean;
  generator?: { id: string; fullName: string };
}

export interface StudentReportData {
  studentId: string;
  groupId: string | null;
  submissionCount: number;
  gradedCount: number;
  avgScorePct: number;
  topics: TopicStat[];
  weakTopics: TopicStat[];
  strongTopics: TopicStat[];
}

export interface StudentReport {
  reportData: StudentReportData;
  llmResponse: LlmInsights | null;
  generatedAt: string;
}
