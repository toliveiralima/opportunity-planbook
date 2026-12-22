import type { ApplicationItem, Opportunity, OpportunityGroup } from '../types';
import {
  APPLICATION_STAGE_LABELS,
  ELIGIBILITY_LABELS,
  evaluateEligibility,
  formatDateBr,
  GROUP_LABELS,
} from './domain';

/**
 * Neutralize spreadsheet formula injection (=, +, -, @, tab, CR) and apply RFC 4180 quoting.
 */
export function escapeCsvCell(value: unknown): string {
  const raw = value === null || value === undefined ? '' : String(value);
  const cleaned = raw.replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F]/g, '');
  const trimmedStart = cleaned.trimStart();
  const safe =
    trimmedStart.startsWith('=') ||
    trimmedStart.startsWith('+') ||
    trimmedStart.startsWith('-') ||
    trimmedStart.startsWith('@') ||
    cleaned.startsWith('\t') ||
    cleaned.startsWith('\r')
      ? `'${cleaned}`
      : cleaned;
  if (/[",\r\n]/.test(safe)) {
    return `"${safe.replace(/"/g, '""')}"`;
  }
  return safe;
}

function serializeCsv(header: string[], rows: unknown[][]): string {
  // UTF-8 BOM and CRLF for spreadsheet readers on Windows.
  const lines = [header, ...rows].map((row) => row.map(escapeCsvCell).join(','));
  return '\uFEFF' + lines.join('\r\n') + '\r\n';
}

export function generateOpportunitiesCsv(opportunities: Opportunity[]): string {
  const header = [
    'Título',
    'Grupo',
    'Situação',
    'Favorita',
    'Elegibilidade',
    'Prazo principal',
    'Prazo benefício',
    'Benefício',
    'Remoto',
    'Gratuito',
    'Remuneração / Valor',
    'Status remuneração',
    'Custos / Condições',
    'Esforço',
    'Compatibilidade (1-5)',
    'Valor (1-5)',
    'Etiquetas',
    'Documentos necessários',
    'Fonte',
    'URL',
    'Verificado em',
    'Exemplo fictício',
    'Observações',
  ];

  const rows = opportunities.map((o) => {
    const elig = evaluateEligibility(o.criteria);
    return [
      o.title,
      GROUP_LABELS[o.group],
      o.archived ? 'Arquivada' : 'Ativa',
      o.favorite ? 'Sim' : 'Não',
      ELIGIBILITY_LABELS[elig.status],
      o.deadline ? formatDateBr(o.deadline) : '',
      o.benefitDeadline ? formatDateBr(o.benefitDeadline) : '',
      o.benefitLabel || '',
      o.isRemote === true ? 'Sim' : o.isRemote === false ? 'Não' : 'Desconhecido',
      o.isFree === true ? 'Sim' : o.isFree === false ? 'Não' : 'Desconhecido',
      o.remunerationText,
      o.remunerationStatus,
      o.costsText || '',
      o.effort,
      o.compatibilityLevel,
      o.valueLevel,
      (o.tags || []).join('; '),
      (o.requiredDocs || []).join('; '),
      o.sourceLabel,
      o.url,
      o.verifiedAt ? formatDateBr(o.verifiedAt) : '',
      o.isExample ? 'Sim' : 'Não',
      o.notes,
    ];
  });

  return serializeCsv(header, rows);
}

function cleanMdCell(value: unknown): string {
  return String(value ?? '')
    .replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F]/g, '')
    .replace(/\r?\n/g, ' ')
    .replace(/\|/g, '\\|')
    .trim();
}

export function generateOpportunitiesMarkdown(
  opportunities: Opportunity[],
  todayIso: string,
  heading = 'Opportunity Planbook — Oportunidades exportadas',
): string {
  const lines: string[] = [
    `# ${heading}`,
    '',
    `Exportado localmente em: ${formatDateBr(todayIso)} | Total: ${opportunities.length}`,
    '',
  ];

  if (opportunities.length === 0) {
    lines.push('_Nenhuma oportunidade selecionada para exportação._');
    return lines.join('\n') + '\n';
  }

  lines.push('| Título | Grupo | Elegibilidade | Prazo | Remoto | Gratuito | Fonte |');
  lines.push('| --- | --- | --- | --- | --- | --- | --- |');

  for (const o of opportunities) {
    const elig = evaluateEligibility(o.criteria);
    lines.push(
      `| ${cleanMdCell(o.title)} | ${cleanMdCell(GROUP_LABELS[o.group])} | ${cleanMdCell(ELIGIBILITY_LABELS[elig.status])} | ${o.deadline ? formatDateBr(o.deadline) : 'Sem prazo'} | ${o.isRemote === true ? 'Sim' : o.isRemote === false ? 'Não' : 'Desc.'} | ${o.isFree === true ? 'Sim' : o.isFree === false ? 'Não' : 'Desc.'} | ${cleanMdCell(o.sourceLabel)} |`,
    );
  }

  lines.push('', '## Detalhes');
  for (const o of opportunities) {
    const elig = evaluateEligibility(o.criteria);
    lines.push('');
    lines.push(`### ${cleanMdCell(o.title)}`);
    lines.push(`- **Grupo:** ${GROUP_LABELS[o.group]}${o.archived ? ' (Arquivada)' : ''}${o.favorite ? ' ★ Favorita' : ''}`);
    lines.push(`- **Elegibilidade:** ${ELIGIBILITY_LABELS[elig.status]} — ${cleanMdCell(elig.reason)}`);
    lines.push(`- **Prazo principal:** ${o.deadline ? formatDateBr(o.deadline) : 'Não definido'}`);
    if (o.benefitDeadline) {
      lines.push(`- **Prazo de benefício:** ${formatDateBr(o.benefitDeadline)}${o.benefitLabel ? ` (${cleanMdCell(o.benefitLabel)})` : ''}`);
    }
    if (o.remunerationText) {
      lines.push(`- **Remuneração/valor:** ${cleanMdCell(o.remunerationText)} (${o.remunerationStatus})`);
    }
    if (o.costsText) {
      lines.push(`- **Custos/condições:** ${cleanMdCell(o.costsText)}`);
    }
    if (o.tags && o.tags.length > 0) {
      lines.push(`- **Etiquetas:** ${o.tags.map((t) => `#${cleanMdCell(t)}`).join(' ')}`);
    }
    if (o.requiredDocs && o.requiredDocs.length > 0) {
      lines.push(`- **Documentos:** ${o.requiredDocs.map(cleanMdCell).join('; ')}`);
    }
    lines.push(`- **Fonte oficial:** ${cleanMdCell(o.url)}`);
    if (o.verifiedAt) {
      lines.push(`- **Verificado em:** ${formatDateBr(o.verifiedAt)}`);
    }
    if (o.notes.trim()) {
      lines.push(`- **Observações:** ${cleanMdCell(o.notes)}`);
    }
  }

  return lines.join('\n') + '\n';
}

export function generateApplicationsCsv(applications: ApplicationItem[]): string {
  const header = [
    'Título',
    'Etapa',
    'Prazo',
    'Fonte',
    'Próximo passo',
    'Tarefas concluídas',
    'Total tarefas',
    'Documentos necessários',
    'Observações',
    'Atualizado em',
  ];

  const rows = applications.map((a) => {
    const done = a.tasks.filter((t) => t.done).length;
    return [
      a.title,
      APPLICATION_STAGE_LABELS[a.stage] || a.stage,
      a.deadline ? formatDateBr(a.deadline) : '',
      a.sourceLabel,
      a.nextStep,
      done,
      a.tasks.length,
      (a.requiredDocs || []).join('; '),
      a.notes,
      a.updatedAt,
    ];
  });

  return serializeCsv(header, rows);
}

export interface BenefitTemplatePreset {
  id: string;
  title: string;
  group: OpportunityGroup;
  suggestedUrl: string;
  benefitLabel: string;
  tags: string[];
  requiredDocs: string[];
  notes: string;
}

/**
 * Unverified educational benefit presets for quick manual capture.
 * Every preset ALWAYS starts with status "desconhecido" and never claims active status without user evidence.
 */
export const BENEFIT_TEMPLATE_PRESETS: BenefitTemplatePreset[] = [
  {
    id: 'preset-github-education',
    title: 'GitHub Education (Student Developer Pack)',
    group: 'beneficios',
    suggestedUrl: 'https://education.github.com/pack',
    benefitLabel: 'Pacote de ferramentas para estudantes',
    tags: ['estudante', 'ferramentas', 'codigo'],
    requiredDocs: ['Comprovante de matrícula ativa ou e-mail institucional'],
    notes: 'Modelo para cadastro manual — confira elegibilidade, validade e renovação diretamente na fonte oficial.',
  },
  {
    id: 'preset-azure-students',
    title: 'Azure for Students',
    group: 'beneficios',
    suggestedUrl: 'https://azure.microsoft.com/free/students/',
    benefitLabel: 'Créditos em nuvem educacional',
    tags: ['estudante', 'nuvem', 'microsoft'],
    requiredDocs: ['E-mail acadêmico verificável ou comprovação estudantil'],
    notes: 'Modelo para cadastro manual — verifique região, cotas gratuitas e exigência de renovação na página oficial.',
  },
  {
    id: 'preset-microsoft-developer',
    title: 'Microsoft Developer Program',
    group: 'beneficios',
    suggestedUrl: 'https://developer.microsoft.com/',
    benefitLabel: 'Recursos e ambiente de desenvolvimento',
    tags: ['desenvolvimento', 'microsoft', 'ferramentas'],
    requiredDocs: ['Conta Microsoft e verificação das regras vigentes'],
    notes: 'Modelo para cadastro manual — não assuma licença ativa sem comprovação oficial.',
  },
  {
    id: 'preset-jetbrains-student',
    title: 'JetBrains Educational License',
    group: 'beneficios',
    suggestedUrl: 'https://www.jetbrains.com/community/education/',
    benefitLabel: 'Licença educacional de IDEs',
    tags: ['estudante', 'ide', 'ferramentas'],
    requiredDocs: ['E-mail institucional, ISIC ou comprovante oficial de matrícula'],
    notes: 'Modelo para cadastro manual — verifique termos de uso não comercial e data de expiração anual.',
  },
  {
    id: 'preset-google-cloud-edu',
    title: 'Google Cloud for Education / Créditos',
    group: 'beneficios',
    suggestedUrl: 'https://cloud.google.com/edu',
    benefitLabel: 'Créditos e trilhas de aprendizagem em nuvem',
    tags: ['estudante', 'nuvem', 'certificacao'],
    requiredDocs: ['Confirmação de programa/curso elegível na instituição'],
    notes: 'Modelo para cadastro manual — confira disponibilidade para sua instituição e requisitos de faturamento.',
  },
];
