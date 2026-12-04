import js from '@eslint/js'
import pluginReact from 'eslint-plugin-react'
import pluginReactHooks from 'eslint-plugin-react-hooks'
import pluginVitest from 'eslint-plugin-vitest'
import tseslint from 'typescript-eslint'

/**
 * Type-aware linting needs every linted file to belong to a TypeScript project that includes it.
 * This repo has three check targets — renderer/preload, the main process, and the test tree — so
 * each gets its own `parserOptions.project`. A single project for all files used to mean everything
 * outside the renderer failed with a "file not found in any of the provided project(s)" parse error,
 * which reads as "no problems found" for the main process: ESLint never got far enough to check it.
 */
export default tseslint.config(
  { ignores: ['node_modules/', 'out/', 'dist/', 'release/', '*.config.*', '*.md'] },
  js.configs.recommended,
  ...tseslint.configs.recommended,
  {
    files: ['**/*.{ts,tsx}'],
    plugins: {
      react: pluginReact,
      'react-hooks': pluginReactHooks,
      vitest: pluginVitest
    },
    languageOptions: {
      parserOptions: {
        ecmaFeatures: { jsx: true },
        project: './tsconfig.json'
      },
      globals: {
        ...pluginVitest.environments.env.globals
      }
    },
    settings: {
      react: { version: '18.3' }
    },
    rules: {
      ...pluginReact.configs.recommended.rules,
      ...pluginReactHooks.configs.recommended.rules,
      'react/react-in-jsx-scope': 'off',
      'react/prop-types': 'off',
      '@typescript-eslint/no-explicit-any': 'warn',
      '@typescript-eslint/no-unused-vars': ['warn', { argsIgnorePattern: '^_' }]
    }
  },
  // Main process: `composite`-free tsconfig.node.json, which is where Electron APIs are declared.
  {
    files: ['src/main/**/*.ts'],
    languageOptions: {
      parserOptions: { project: './tsconfig.node.json' }
    }
  },
  // Tests: their own project, so `tests/**` importing from both processes is not caught between two
  // mutually exclusive file lists.
  {
    files: ['tests/**/*.ts', 'src/test/**/*.ts'],
    languageOptions: {
      parserOptions: { project: './tsconfig.test.json' }
    },
    rules: {
      ...pluginVitest.configs.recommended.rules,
      'vitest/no-disabled-tests': 'warn',
      'vitest/prefer-to-have-length': 'warn'
    }
  }
)
