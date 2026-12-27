# dependency-maintenance Specification

## Purpose

Define reproducible dependency maintenance and integration into main while preserving the production release boundary.

## Requirements

### Requirement: Reproducible dependency integration

Dependency maintenance SHALL keep package.json and package-lock.json coherent, SHALL support clean installation with npm ci on the configured Node 24 runtime, and SHALL pass ordinary repository checks without production credentials. Selected updates SHALL NOT silently refresh unrelated dependencies or alter bot behavior contracts.

#### Scenario: Clean installation of selected updates

- **WHEN** the selected dependency versions are installed from the committed lockfile
- **THEN** npm ci succeeds and the complete type, lint, format and test checks pass

### Requirement: Maintenance release boundary

Dependency and workflow-action updates SHALL use a dedicated agent branch and a reviewed PR targeting main with Quality checks passing. A merge into main SHALL NOT activate production deployment. Superseded dependency PRs SHALL remain open until their replacement is integrated successfully.

#### Scenario: Replacement maintenance PR is integrated

- **WHEN** the maintenance PR passes Quality checks and merges into main
- **THEN** local main is aligned to origin/main and the superseded PRs can be closed without a production deployment

#### Scenario: Selected action reference is updated

- **WHEN** a workflow action reference changes
- **THEN** its remote tag is verified and the workflow keeps read-only permissions and no secrets
