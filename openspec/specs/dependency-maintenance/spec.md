# dependency-maintenance Specification

## Purpose

Define reproducible dependency maintenance and integration into develop while preserving the production release boundary and operational Google Sheets.

## Requirements

### Requirement: Reproducible dependency integration

Dependency maintenance SHALL keep package.json and package-lock.json coherent, SHALL support clean installation with npm ci on the configured Node 24 runtime, and SHALL pass ordinary repository checks without production credentials. Selected updates SHALL NOT silently refresh unrelated dependencies or alter bot behavior contracts.

#### Scenario: Clean installation of selected updates

- **WHEN** the selected dependency versions are installed from the committed lockfile
- **THEN** npm ci succeeds and the complete type, lint, format and test checks pass

### Requirement: Develop maintenance release boundary

Dependency and workflow-action updates SHALL use a dedicated agent branch and a reviewed PR targeting develop with Quality checks passing. A develop merge SHALL NOT activate production deployment or mutate operational Sheets. Superseded dependency PRs SHALL remain open until their replacement is integrated successfully.

#### Scenario: Replacement maintenance PR is integrated

- **WHEN** the maintenance PR passes Quality checks and merges into develop
- **THEN** local develop is aligned to origin/develop and the superseded PRs can be closed without a production deployment

#### Scenario: Selected action reference is updated

- **WHEN** an AWS credentials action reference changes
- **THEN** its remote tag is verified while the production job conditions, permissions and configuration remain unchanged
