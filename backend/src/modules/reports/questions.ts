import type { answerType, formQuestions } from "../../db/schema/index.ts";

/*
 * The questions of a form, the answers they take, and the starter form every
 * company begins with. Pure rules: no database here.
 */

export type AnswerType = (typeof answerType.enumValues)[number];
export type Question = typeof formQuestions.$inferSelect;

/** An answer as it is stored: text, a number, or the chosen options. */
export type AnswerValue = string | number | string[];

export type QuestionInput = {
  key?: string | null;
  text: string;
  type: AnswerType;
  required: boolean;
  help: string | null;
  choices: string[];
  skipIfKey: string | null;
  skipIfValue: string | null;
};

export const TYPE_WORDS: Record<AnswerType, string> = {
  date: "Date",
  text: "Text",
  long_text: "Long text",
  number: "Number",
  number_total: "Number, added up",
  single_choice: "Single choice",
  multiple_choice: "Multiple choice",
  photo: "Photo",
  signature: "Signature",
};

/**
 * The keys the report and the manifest read. These questions keep their type.
 * A form may drop any of them, so whoever reads one does without it.
 */
export const SYSTEM_KEYS = {
  removalDate: "removal_date",
  driverName: "driver_name",
  tankGallons: "tank_gallons",
  beforePhotos: "before_photos",
  trapCondition: "trap_condition",
  trap1Gallons: "trap_1_gallons",
  otherTrapsGallons: "traps_2_8_gallons",
  totalGallons: "total_gallons",
  grayWaterGallons: "gray_water_gallons",
  fogGallons: "fog_gallons",
  afterPhotos: "after_photos",
  workAreaPhotos: "work_area_photos",
  serviceResult: "service_result",
  findings: "findings",
  haulerName: "hauler_name",
  haulerSignature: "hauler_signature",
  customerName: "customer_name",
  customerSignature: "customer_signature",
} as const;

/** The photo stage a photo question files its pictures under. */
export const STAGE_OF_KEY: Record<string, "before" | "after" | "work_area"> = {
  [SYSTEM_KEYS.beforePhotos]: "before",
  [SYSTEM_KEYS.afterPhotos]: "after",
  [SYSTEM_KEYS.workAreaPhotos]: "work_area",
};

/** The signature a signature question stands for. */
export const ROLE_OF_KEY: Record<string, "hauler" | "customer"> = {
  [SYSTEM_KEYS.haulerSignature]: "hauler",
  [SYSTEM_KEYS.customerSignature]: "customer",
};

/** The questions of the Sign screen: the names and the signatures. */
export const SIGN_KEYS: readonly string[] = [
  SYSTEM_KEYS.haulerName,
  SYSTEM_KEYS.haulerSignature,
  SYSTEM_KEYS.customerName,
  SYSTEM_KEYS.customerSignature,
];

export const SERVICE_RESULTS = [
  "Completed",
  "Completed with exceptions",
  "Partial",
] as const;

const starter = (
  key: string | null,
  text: string,
  type: AnswerType,
  more: Partial<Omit<QuestionInput, "key" | "text" | "type">> = {},
): QuestionInput => ({
  key,
  text,
  type,
  required: true,
  help: null,
  choices: [],
  skipIfKey: null,
  skipIfValue: null,
  ...more,
});

/**
 * The client's grease trap service report, the 23 questions of the design.
 * A number_total question lists the keys it adds up in "choices".
 */
export const STARTER_FORM = {
  name: "Grease trap service report",
  badge: "Service report",
  questions: [
    starter(SYSTEM_KEYS.removalDate, "Removal date", "date"),
    starter(SYSTEM_KEYS.driverName, "Driver name", "text"),
    starter(SYSTEM_KEYS.tankGallons, "Tank gallons, tanks 1 to 4", "number", {
      help: "Gallons on the truck before this job, all tanks together",
    }),
    starter(null, "Site access and safety checks", "multiple_choice", {
      help: "Tick every check you completed",
      choices: [
        "Access confirmed with the site contact",
        "Work area marked off",
        "Lids and covers checked before opening",
        "Spill kit and protective gear on hand",
      ],
    }),
    starter(SYSTEM_KEYS.beforePhotos, "Before cleaning", "photo", {
      help: "Photograph each trap and the area around it before you open anything. The photos are your proof if damage is reported later.",
    }),
    starter(
      SYSTEM_KEYS.trapCondition,
      "Unit condition and location by trap",
      "long_text",
      {
        help: "Trap 1: under the dish sink, lid cracked. Trap 2: ...",
      },
    ),
    starter(null, "Grease thickness, inches", "number"),
    starter(null, "Sludge thickness, inches", "number"),
    starter(SYSTEM_KEYS.trap1Gallons, "Trap 1 gallons removed", "number"),
    starter(
      SYSTEM_KEYS.otherTrapsGallons,
      "Additional traps 2 to 8, gallons by unit",
      "number",
      { required: false, help: "Leave empty when there is one trap" },
    ),
    starter(SYSTEM_KEYS.totalGallons, "Total gallons removed", "number_total", {
      help: "Added up from the traps",
      choices: [SYSTEM_KEYS.trap1Gallons, SYSTEM_KEYS.otherTrapsGallons],
    }),
    starter(SYSTEM_KEYS.grayWaterGallons, "Gray water, gallons", "number"),
    starter(SYSTEM_KEYS.fogGallons, "FOG collected, gallons", "number", {
      help: "Fats, oils and grease",
    }),
    starter(null, "Pumping, cleaning and inspection", "multiple_choice", {
      help: "Tick every check you completed",
      choices: [
        "Grease and wastewater pumped, no gray water returned",
        "Bottom sludge and food debris removed",
        "All compartments cleaned",
        "Accessible surfaces scraped",
        "Inlet and outlet connections cleaned",
      ],
    }),
    starter(SYSTEM_KEYS.afterPhotos, "After cleaning", "photo", {
      help: "Photograph each trap after cleaning, lids off.",
    }),
    starter(null, "Restoration and cleanup", "multiple_choice", {
      help: "Tick every check you completed",
      choices: [
        "Refilled with clean water",
        "Lids secured",
        "Drainage verified",
        "No leaks or backups",
      ],
    }),
    starter(SYSTEM_KEYS.workAreaPhotos, "Completed work area", "photo", {
      help: "Shows the lids secured and the floor left clean.",
    }),
    starter(SYSTEM_KEYS.serviceResult, "Service result", "single_choice", {
      choices: [...SERVICE_RESULTS],
    }),
    starter(SYSTEM_KEYS.findings, "Findings and recommendations", "long_text", {
      required: false,
    }),
    starter(SYSTEM_KEYS.haulerName, "Hauler printed name", "text"),
    starter(SYSTEM_KEYS.haulerSignature, "Hauler signature", "signature", {
      help: "I certify that the pickup and service information above is accurate.",
    }),
    starter(SYSTEM_KEYS.customerName, "Customer name", "text"),
    starter(
      SYSTEM_KEYS.customerSignature,
      "Customer acknowledgment signature",
      "signature",
      { required: false },
    ),
  ],
};

export const isSystemKey = (key: string): boolean =>
  (Object.values(SYSTEM_KEYS) as string[]).includes(key);

/* ---------- Answers ---------- */

export type AnswerProblem = string;

/** Checks one typed answer against its question. Null means it fits. */
export function checkAnswer(
  question: Pick<Question, "type" | "choices">,
  value: unknown,
): AnswerProblem | null {
  switch (question.type) {
    case "date":
      return typeof value === "string" &&
        /^\d{4}-\d{2}-\d{2}$/.test(value) &&
        !Number.isNaN(Date.parse(`${value}T00:00:00Z`))
        ? null
        : "Choose a date.";
    case "text":
      return typeof value === "string" && value.trim().length <= 500
        ? null
        : "Use at most 500 characters.";
    case "long_text":
      return typeof value === "string" && value.trim().length <= 4000
        ? null
        : "Use at most 4,000 characters.";
    case "number":
      return typeof value === "number" &&
        Number.isFinite(value) &&
        value >= 0 &&
        value <= 1_000_000
        ? null
        : "Enter a number, 0 or more.";
    case "number_total":
      return "This is added up by itself.";
    case "single_choice":
      return typeof value === "string" && question.choices.includes(value)
        ? null
        : "Choose one of the options.";
    case "multiple_choice":
      return Array.isArray(value) &&
        value.every(
          (item) => typeof item === "string" && question.choices.includes(item),
        ) &&
        new Set(value).size === value.length
        ? null
        : "Tick options from the list.";
    case "photo":
      return "Photos are added with the camera, not typed.";
    case "signature":
      return "Signatures are drawn on the Sign screen.";
  }
}

/** An answer with the spaces around it gone. */
export function cleanAnswer(
  question: Pick<Question, "type">,
  value: AnswerValue,
): AnswerValue {
  if (typeof value === "string") return value.trim();
  if (question.type === "number" && typeof value === "number") {
    return Math.round(value * 100) / 100;
  }
  return value;
}

/** What a report holds for each question, by question key. */
export type Answered = {
  /** Typed answers. */
  values: Map<string, AnswerValue>;
  /** Photos per question key. */
  photos: Map<string, number>;
  /** Signatures by role. */
  signatures: Set<"hauler" | "customer">;
};

/**
 * A question is skipped when the question it points at has the answer the
 * rule names. A multiple choice answer counts when it includes the value.
 */
export function isSkipped(
  question: Pick<Question, "skipIfKey" | "skipIfValue">,
  values: Pick<Answered, "values">["values"],
): boolean {
  if (!question.skipIfKey || question.skipIfValue === null) return false;
  const answer = values.get(question.skipIfKey);
  if (answer === undefined) return false;
  if (Array.isArray(answer)) return answer.includes(question.skipIfValue);
  return String(answer) === question.skipIfValue;
}

/** The number a number_total question shows: its sources added up. */
export function totalOf(
  question: Pick<Question, "choices">,
  values: Pick<Answered, "values">["values"],
): number {
  return question.choices.reduce((sum, key) => {
    const value = values.get(key);
    return sum + (typeof value === "number" ? value : 0);
  }, 0);
}

export function isAnswered(question: Question, answered: Answered): boolean {
  switch (question.type) {
    case "photo":
      return (answered.photos.get(question.key) ?? 0) > 0;
    case "signature": {
      const role = ROLE_OF_KEY[question.key];
      return role ? answered.signatures.has(role) : false;
    }
    case "number_total":
      return question.choices.some((key) => answered.values.has(key));
    case "multiple_choice": {
      const value = answered.values.get(question.key);
      return Array.isArray(value) && value.length > 0;
    }
    default: {
      const value = answered.values.get(question.key);
      return value !== undefined && value !== "";
    }
  }
}

/** The questions the report still needs before it can be completed. */
export function missingAnswers(
  questions: Question[],
  answered: Answered,
): Question[] {
  return questions.filter(
    (question) =>
      question.required &&
      !isSkipped(question, answered.values) &&
      !isAnswered(question, answered),
  );
}

/** The gallons of a report, from its system questions. */
export function gallonsOf(
  questions: Question[],
  values: Answered["values"],
): {
  totalGallons: number;
  grayWaterGallons: number | null;
  fogGallons: number | null;
} {
  const number = (key: string): number | null => {
    const value = values.get(key);
    return typeof value === "number" ? value : null;
  };
  const total = questions.find(
    (question) =>
      question.key === SYSTEM_KEYS.totalGallons &&
      question.type === "number_total",
  );
  const totalGallons = total
    ? totalOf(total, values)
    : (number(SYSTEM_KEYS.trap1Gallons) ?? 0) +
      (number(SYSTEM_KEYS.otherTrapsGallons) ?? 0);
  return {
    totalGallons: Math.round(totalGallons),
    grayWaterGallons: number(SYSTEM_KEYS.grayWaterGallons),
    fogGallons: number(SYSTEM_KEYS.fogGallons),
  };
}

/** How far the report is: answered questions out of the ones that show. */
export function progressOf(
  questions: Question[],
  answered: Answered,
): { answered: number; total: number; next: number | null } {
  const shown = questions.filter(
    (question) => !isSkipped(question, answered.values),
  );
  const done = shown.filter((question) => isAnswered(question, answered));
  const next = shown.find(
    (question) => question.required && !isAnswered(question, answered),
  );
  return {
    answered: done.length,
    total: shown.length,
    next: next ? next.position : null,
  };
}
