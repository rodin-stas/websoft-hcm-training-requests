import eslint from "@eslint/js";
import stylistic from "@stylistic/eslint-plugin";
import { defineConfig } from "eslint/config";
import tseslint from "typescript-eslint";

// Стилевые правила в ESLint 10 живут в @stylistic: semi, quotes, indent и остальные подключены оттуда.
const style = {
  "@stylistic/semi": ["error", "always"],
  "@stylistic/quotes": ["error", "double", { avoidEscape: true }],
  "@stylistic/indent": ["error", 2, { SwitchCase: 1 }],
  "@stylistic/max-len": ["error", {
    code: 120,
    ignoreTemplateLiterals: true,
    ignoreStrings: true,
    ignoreComments: true,
  }],
  "@stylistic/comma-dangle": ["error", "always-multiline"],
  "@stylistic/no-trailing-spaces": "error",
  "@stylistic/no-multi-spaces": "error",
  "@stylistic/no-multiple-empty-lines": ["error", { max: 1, maxEOF: 0 }],
  "@stylistic/eol-last": ["error", "always"],
  "@stylistic/space-before-function-paren": ["error", {
    anonymous: "never",
    named: "never",
    asyncArrow: "always",
  }],
  "@stylistic/space-in-parens": ["error", "never"],
  "@stylistic/space-infix-ops": "error",
  "@stylistic/space-before-blocks": "error",
  "@stylistic/keyword-spacing": ["error", { after: true }],
  "@stylistic/function-call-spacing": ["error", "never"],
  "@stylistic/multiline-ternary": ["error", "always-multiline"],
  "@stylistic/one-var-declaration-per-line": ["error", "always"],
  // Скобки, списки аргументов, объекты и массивы: либо всё в одну строку, либо каждый элемент
  // на своей строке. Раньше это делали object-curly-newline и function-call-argument-newline,
  // в @stylistic 6 их заменило одно правило.
  "@stylistic/list-style": ["error", {
    singleLine: { spacing: "never" },
    overrides: {
      "{}": { singleLine: { spacing: "always" } },
      ImportDeclaration: { singleLine: { spacing: "always" } },
      ExportNamedDeclaration: { singleLine: { spacing: "always" } },
      ObjectPattern: { singleLine: { spacing: "always" } },
    },
  }],
  "@stylistic/padding-line-between-statements": [
    "error",
    { blankLine: "never", prev: "return", next: "*" },
    { blankLine: "always", prev: "*", next: ["for", "if"] },
    { blankLine: "always", prev: ["for", "if"], next: "*" },
  ],
};

const quality = {
  "one-var": ["error", "never"],
  "no-unneeded-ternary": "error",
  "no-nested-ternary": "error",
  "no-lonely-if": "error",
  "no-return-assign": "error",
  "no-duplicate-imports": "error",
  "no-case-declarations": "error",
  "no-empty-function": "error",
  "no-alert": "error",
  // id в HCM 64-битные и не помещаются в double без потерь, но платформа хранит их так сама.
  "no-loss-of-precision": "off",
};

// Серверный JS SP-XML старше ES5 и местами строже его. Всё ниже TypeScript собирает без ошибок,
// а падает это только на стенде, поэтому ловим заранее.
const spxmlRestrictions = [
  {
    selector: "ForOfStatement",
    message: "for…of компилируется в «var _i = 0, rows_1 = …», а объявления через запятую SP-XML не понимает. Нужен цикл по индексу.",
  },
  {
    selector: ":matches(ArrowFunctionExpression, FunctionExpression)",
    message: "Анонимные и стрелочные функции в серверном коде не работают. Нужно объявление функции.",
  },
  {
    selector: "ClassDeclaration, ClassExpression",
    message: "Класс компилируется в функциональное выражение, а оно в серверном коде не работает.",
  },
  {
    selector: "LogicalExpression[operator='??'], ChainExpression",
    message: "?? и ?. компилируются во временные переменные через запятую. Нужна явная проверка на undefined.",
  },
  {
    selector: "SpreadElement",
    message: "Spread компилируется в хелпер __assign или __spreadArray на верхнем уровне файла: библиотека перестаёт загружаться.",
  },
  {
    selector: "ObjectPattern, ArrayPattern",
    message: "Деструктуризация компилируется в объявление через запятую. Нужно читать поля по одному.",
  },
  {
    selector: "MemberExpression[object.type='ArrayExpression']",
    message: "Вызов метода прямо на литерале массива парсер SP-XML не принимает. Сначала положите массив в переменную.",
  },
  {
    selector: "CallExpression[callee.property.name=/^(map|filter|forEach|reduce|some|every|find|findIndex|slice|concat|includes)$/]",
    message: "У массивов SP-XML нет этого метода. Нужен цикл или платформенная функция (ArraySelect, ArrayExtract, ArrayOptFind, ArrayUnion, ArrayRange).",
  },
  {
    selector: "CallExpression[callee.name=/^(Number|parseInt|parseFloat)$/], MemberExpression[object.name='Math']",
    message: "Нужны платформенные OptInt, OptReal, Int.",
  },
];

export default defineConfig(
  { ignores: ["node_modules/"] },
  {
    files: ["**/*.ts"],
    extends: [eslint.configs.recommended, tseslint.configs.recommended],
    plugins: { "@stylistic": stylistic },
    rules: {
      // Глобальные объекты платформы описаны в @wshcmx/types, TypeScript их и проверяет.
      "no-undef": "off",
      ...style,
      ...quality,
      "@typescript-eslint/array-type": "error",
    },
  },
  {
    // Серверный код: библиотеки, шаблон API и скрипты документооборота.
    files: ["src/**/*.ts"],
    languageOptions: {
      parserOptions: {
        project: "./tsconfig.eslint.json",
        tsconfigRootDir: import.meta.dirname,
      },
    },
    rules: {
      "no-restricted-syntax": ["error", ...spxmlRestrictions],
      // && и || в SP-XML работают только с булевыми значениями, а объект в условии надо явно
      // сравнивать с undefined. Правило требует того же от любого условия.
      // На сервере alert не показывает окно, а пишет в журнал платформы (xhttp, журнал агента).
      "no-alert": "off",
      "@typescript-eslint/strict-boolean-expressions": ["error", {
        allowString: false,
        allowNumber: false,
        allowNullableObject: false,
      }],
    },
  },
  {
    // Скрипт документооборота отдаёт результат через переменные контекста (WORKFLOW_ACTION_MESSAGE и др.):
    // они объявлены через declare let и только присваиваются.
    files: ["src/workflow/**/*.ts"],
    rules: {
      "prefer-const": "off",
      "@typescript-eslint/no-unused-vars": ["error", { varsIgnorePattern: "^[A-Z][A-Z_]+$" }],
    },
  },
  {
    // Библиотеки загружаются через OpenCodeLib: на верхнем уровне допустимы только объявления функций.
    files: ["src/lib/**/*.ts"],
    rules: {
      "no-restricted-syntax": ["error", ...spxmlRestrictions, {
        selector: "Program > VariableDeclaration, Program > ExportNamedDeclaration > VariableDeclaration",
        message: "Переменная на верхнем уровне ломает загрузку библиотеки через OpenCodeLib. Перенесите значение в функцию.",
      }],
    },
  },
  {
    // Скрипты для стенда: тот же серверный JS, только без сборки, поэтому на верхнем уровне var.
    files: ["scripts/**/*.js"],
    extends: [eslint.configs.recommended],
    plugins: { "@stylistic": stylistic },
    languageOptions: { sourceType: "script" },
    rules: {
      "no-undef": "off",
      "no-unused-vars": "off",
      "no-restricted-syntax": ["error", ...spxmlRestrictions],
      ...style,
      ...quality,
    },
  },
);
