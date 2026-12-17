export function monorepo(packageJsonRootDir: any): {
    root: boolean;
    extends: string[];
    plugins: string[];
    parserOptions: {
        project: boolean;
    };
    settings: {
        'import/external-module-folders': string[];
        'import/resolver': {
            typescript: {
                project: string[];
            };
        };
    };
    env: {
        node: boolean;
        es6: boolean;
        browser: boolean;
        jest: boolean;
    };
    overrides: ({
        files: string[];
        rules: {
            '@typescript-eslint/no-unused-vars': string;
            'no-console'?: undefined;
            'no-undef'?: undefined;
            'prefer-rest-params'?: undefined;
            'max-classes-per-file'?: undefined;
            'func-names'?: undefined;
            '@typescript-eslint/explicit-function-return-type'?: undefined;
            'import/no-extraneous-dependencies'?: undefined;
            '@typescript-eslint/no-floating-promises'?: undefined;
            'promise/valid-params'?: undefined;
        };
    } | {
        files: string[];
        rules: {
            'no-console': string;
            'no-undef': string;
            'prefer-rest-params': string;
            'max-classes-per-file': string;
            'func-names': string;
            '@typescript-eslint/no-unused-vars': string;
            '@typescript-eslint/explicit-function-return-type': string;
            'import/no-extraneous-dependencies'?: undefined;
            '@typescript-eslint/no-floating-promises'?: undefined;
            'promise/valid-params'?: undefined;
        };
    } | {
        files: string;
        rules: {
            'no-undef': string;
            'no-console': string;
            '@typescript-eslint/no-unused-vars': string;
            'import/no-extraneous-dependencies': string;
            '@typescript-eslint/no-floating-promises': string;
            '@typescript-eslint/explicit-function-return-type': string;
            'prefer-rest-params'?: undefined;
            'max-classes-per-file'?: undefined;
            'func-names'?: undefined;
            'promise/valid-params'?: undefined;
        };
    } | {
        files: string[];
        rules: {
            'max-classes-per-file': string;
            'promise/valid-params': string;
            'no-console': string;
            'func-names': string;
            '@typescript-eslint/explicit-function-return-type': string;
            '@typescript-eslint/no-unused-vars': string;
            'no-undef'?: undefined;
            'prefer-rest-params'?: undefined;
            'import/no-extraneous-dependencies'?: undefined;
            '@typescript-eslint/no-floating-promises'?: undefined;
        };
    } | {
        files: string[];
        rules: {
            '@typescript-eslint/explicit-function-return-type': string;
            '@typescript-eslint/no-unused-vars'?: undefined;
            'no-console'?: undefined;
            'no-undef'?: undefined;
            'prefer-rest-params'?: undefined;
            'max-classes-per-file'?: undefined;
            'func-names'?: undefined;
            'import/no-extraneous-dependencies'?: undefined;
            '@typescript-eslint/no-floating-promises'?: undefined;
            'promise/valid-params'?: undefined;
        };
    } | {
        files: string[];
        rules: {
            'no-console': string;
            '@typescript-eslint/no-unused-vars'?: undefined;
            'no-undef'?: undefined;
            'prefer-rest-params'?: undefined;
            'max-classes-per-file'?: undefined;
            'func-names'?: undefined;
            '@typescript-eslint/explicit-function-return-type'?: undefined;
            'import/no-extraneous-dependencies'?: undefined;
            '@typescript-eslint/no-floating-promises'?: undefined;
            'promise/valid-params'?: undefined;
        };
    })[];
    ignorePatterns: string[];
    rules: {
        'import/no-named-as-default': string;
        'import/no-import-module-exports': string;
        'import/prefer-default-export': string;
        'import/no-cycle': string;
        'import/namespace': string;
        'import/extensions': string;
        'import/no-extraneous-dependencies': (string | {
            devDependencies: string[];
        })[];
        'no-use-before-define': string;
        'no-prototype-builtins': string;
        'no-case-declarations': string;
        'no-parameter-reassignment': string;
        'array-type': string;
        'import-name': string;
        'default-case': string;
        'no-new': string;
        'no-empty': string;
        'no-continue': string;
        'global-require': string;
        'no-promise-executor-return': string;
        'no-void': string;
        'no-bitwise': string;
        'no-useless-return': string;
        'no-console': (string | {
            allow: string[];
        })[];
        'no-async-promise-executor': string;
        'no-return-await': string;
        'no-plusplus': string;
        'no-return-assign': string;
        'prefer-destructuring': string;
        'no-await-in-loop': string;
        'no-restricted-syntax': string;
        'no-param-reassign': string;
        'no-underscore-dangle': string;
        'class-methods-use-this': string;
        'consistent-return': (string | {
            treatUndefinedAsUnspecified: boolean;
        })[];
        'spaced-comment': (string | {
            markers: string[];
        })[];
        'require-await': string;
        'arrow-body-style': string;
        'jest/no-conditional-expect': string;
        '@typescript-eslint/no-implied-eval': string;
        '@typescript-eslint/no-explicit-any': string;
        '@typescript-eslint/no-use-before-define': string;
        '@typescript-eslint/ban-ts-comment': string;
        '@typescript-eslint/ban-types': string;
        '@typescript-eslint/space-before-function-paren': string;
        '@typescript-eslint/object-literal-sort-keys': string;
        '@typescript-eslint/no-empty-interface': string;
        '@typescript-eslint/no-namespace': string;
        '@typescript-eslint/ordered-imports': string;
        '@typescript-eslint/return-await': string;
        '@typescript-eslint/require-await': string;
        '@typescript-eslint/no-floating-promises': string;
        '@typescript-eslint/no-shadow': (string | {
            ignoreTypeValueShadow: boolean;
            ignoreFunctionTypeParameterNameValueShadow: boolean;
        })[];
        'no-unused-vars': string;
        '@typescript-eslint/naming-convention': (string | {
            selector: string;
            format: string[];
            leadingUnderscore: string;
            trailingUnderscore: string;
            modifiers?: undefined;
        } | {
            selector: string;
            format: string[];
            modifiers: string[];
            leadingUnderscore: string;
            trailingUnderscore?: undefined;
        } | {
            selector: string;
            format: string[];
            leadingUnderscore?: undefined;
            trailingUnderscore?: undefined;
            modifiers?: undefined;
        })[];
        '@typescript-eslint/no-unused-vars': (string | {
            argsIgnorePattern: string;
            varsIgnorePattern: string;
            caughtErrorsIgnorePattern: string;
        })[];
        '@typescript-eslint/no-require-imports': string;
        '@typescript-eslint/object-literal-shorthand': string;
        '@typescript-eslint/object-shorthand-properties-first': string;
        '@typescript-eslint/no-unsafe-function-type': string;
        '@typescript-eslint/no-var-requires': string;
        '@typescript-eslint/explicit-module-boundary-types': string;
        '@typescript-eslint/no-empty-object-type': string;
        '@typescript-eslint/explicit-function-return-type': (string | {
            allowExpressions: boolean;
            allowHigherOrderFunctions: boolean;
        })[];
        '@typescript-eslint/no-inferrable-types': string;
        '@typescript-eslint/member-ordering': (string | {
            default: string[];
        })[];
    };
};
