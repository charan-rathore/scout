# Scout 2.0 | Visual architecture and dashboard concept

Companion to [Scout 2.0 roadmap](scout-v2-plan.md) and [living implementation plan](../../plan.md). These are proposed diagrams, illustrative dashboard wireframes and planning charts, not shipped UI, live business data or measured training results. Mermaid diagrams render natively in GitHub Markdown. The customer-facing interface stays voice-first; the operational dashboard is internal and role-gated.

## 1. Four product pillars

| Scout Voice | Scout Admin |
| --- | --- |
| Customer conversation, microphone, phone, approvals, Rewind | Local business discovery, digital audits, CRM, eligible outreach, conversion |
| **Scout Growth** | **Scout Intelligence** |
| Website builder, research, content, publishing, reception | Scout Brain, Scout Gym, ScoutBench, memory, evaluation, training |

```mermaid
flowchart TB
    Owner["Business owner"] --> Voice["Scout Voice"]
    Team["Internal team"] --> Admin["Scout Admin"]
    Voice --> Runtime["Shared agent runtime and business memory"]
    Admin --> Runtime
    Runtime --> Growth["Scout Growth"]
    Runtime --> Intel["Scout Intelligence"]
    Growth --> Site["Website"]
    Growth --> Social["Social and creative"]
    Growth --> Reception["Inbound reception"]
    Intel --> Brain["Scout Brain"]
    Intel --> Gym["Scout Gym"]
    Intel --> Bench["ScoutBench"]
```

## 2. Acquisition and delivery flywheel

```mermaid
flowchart TD
    A["Discover businesses: Treg, location, category"] --> B["Verify digital gaps and score opportunities"]
    B --> C["CRM: review and qualify"]
    C --> G{"Outreach eligible and approved?"}
    G -->|No| H["Hold, suppress or use permitted inbound channel"]
    G -->|Yes| D["Personalized demo and eligible AI sales call"]
    D --> E{"Owner interested and verified?"}
    E -->|No| I["Close or honor opt-out"]
    E -->|Yes| F["Onboard and obtain required permissions"]
    F --> J["Website and approved social content"]
    J --> K["Growth reports and inbound engagement"]
    K --> L["Offline evaluation using permitted or synthetic data"]
    L -.-> B
    L -.-> M["Improve and release validated model"]
```

Publicly listed contact details alone are not outreach permission. Eligibility must be rechecked immediately before dispatch; simulation is the default until operational and compliance gates pass.

## 3. Scout Admin concept

The dashboard below is a static wireframe. Example counters (891 discovered, 457 qualified, 32 interested, 8 converted) are illustrative, not measured Scout results. Business names, scores and ratings in the table are fictional; the screenshot's dentist counts and discovery price have not been reproduced.

```text
+---------------------------------------------------------------------+
| Scout Admin                                     Workspace / role    |
+---------------------------------------------------------------------+
| Overview | Discovery | Leads | Campaigns | Calls | Customers | AI Lab |
+---------------------------------------------------------------------+
| Discovered       Qualified         Interested        Converted      |
| 891              457               32                8              |
+---------------------------------------------------------------------+
| Discover businesses                                                 |
| Find dentists around HSR Layout with good ratings and no website    |
| [ Search ]    [ Review filters ]    [ Estimate cost ]                |
| HSR Layout | Dentists | Website gap | Rating 4.3+                   |
+---------------------------------------------------------------------+
| Business          Rating    Website status      Score    Action     |
| Sample Dental A    4.8      Not found            92      Review     |
| Sample Dental B    4.6      Not found            88      Review     |
| Sample Dental C    4.7      Outdated              76      Review     |
| Sample Dental D    4.5      Unverified            62      Review     |
+---------------------------------------------------------------------+
| Lead detail: sources | audit | preview | outreach eligibility        |
| [ Generate private demo ] [ Simulate call ] [ Call if eligible ]      |
+---------------------------------------------------------------------+
```

| Dashboard area | Intended behavior |
| --- | --- |
| Overview | Cost, discovery and conversion funnel, operational failures |
| Discovery | Natural-language query, editable filters, cost cap, provenance, pagination and deduplication |
| Leads | Spreadsheet-style filters, audit evidence, status, assignment, private website preview |
| Campaigns / Calls | Script versions, test calls, eligible contacts, approval, outcomes, suppression |
| Customers | Verified onboarding, website lifecycle, social connection, approvals |
| AI Lab | Dataset versions, baseline comparisons, traces, evaluation results and budgets |

Suggested discovery query: "Find dentists around HSR Layout with good ratings and no website." A missing URL is not proof of no website: verify separately and distinguish not found, outdated and unverified.

## 4. Voice-first customer concept

```text
+----------------------------------------+
| Scout                         Profile  |
|                                        |
|             [ Microphone ]             |
|           Bolo. Scout banayega.        |
|                                        |
| You: Make a reel for Diwali under 500.  |
| Scout: I will check prices and keep     |
|        your approved customer research.|
|                                        |
| [ Evidence ] [ Reel preview ] [ Undo ] |
| [ Approve action ]     [ Type instead ]|
+----------------------------------------+
```

Use the existing design system and accessible controls; these wireframes are not implementation-ready styling instructions. The owner never needs to navigate the admin CRM.

## 5. Proposed model and training architecture

```mermaid
flowchart TD
    U["Hindi, English or Hinglish voice"] --> S["Wispr Flow / Sarvam / Bolna"]
    S --> B["Scout Brain: model proposes typed actions"]
    B --> M["Business memory"]
    B --> R["Research tool selection"]
    B --> C["Creative planning"]
    M --> G["Deterministic Rewind, contracts and permission guards"]
    R --> G
    C --> G
    G --> X["Execute, verify, restore"]
    X --> T["Permitted or synthetic offline trajectories"]
    T --> W["Deterministic checks and calibrated WhiteCircle rewards"]
    W --> H["Halo SFT and optional GRPO"]
    H --> E["Held-out evaluation and release gate"]
    E -.-> B
```

Training uses the replay environment, not live calls or publishing. Deterministic state and permission guards are never replaced by model decisions. SFT and GRPO are conditional on framework/model support and available compute.

## 6. Proposed reward weights

```mermaid
pie showData
    title Initial reward weight proposal
    "Task completion" : 30
    "Memory and revision correctness" : 25
    "Evidence grounding" : 20
    "Tool efficiency" : 15
    "Language understanding" : 10
```

| Reward | Weight |
| --- | ---: |
| Task completion | 30% |
| Memory / revision correctness | 25% |
| Evidence grounding | 20% |
| Tool efficiency | 15% |
| Language understanding | 10% |

Unauthorized actions, corrupted state, invented evidence and invalid tool arguments are separately enforced hard failures. These are proposed weights, not validated optima.

## 7. ScoutBench dataset composition

Planned 5,000-example corpus across training, development and strictly held-out evaluation splits. Counts are planning targets only. Split by scenario/business and generation lineage before tuning to prevent leakage.

| Category | Target examples | Relative size |
| --- | ---: | --- |
| Multilingual intent | 1,200 | ████████ |
| Multi-turn revisions and memory | 1,500 | ██████████ |
| Research and tool selection | 1,000 | ███████ |
| Evidence and hallucination | 600 | ████ |
| Failure recovery / adversarial | 700 | █████ |
| Total | 5,000 | |

## 8. Competition credit allocation

Dollar-denominated credit amounts from the provided partner list, not a verified account balance. Separate non-dollar allowances are excluded from the total. Credits are restricted to eligible competition work, not commercial acquisition; verify availability and terms before use.

| Provider | Listed USD | Relative size |
| --- | ---: | --- |
| WhiteCircle | 500 | ████████████████████ |
| Modal | 200 | ████████ |
| Baseten | 200 | ████████ |
| Nebius | 150 | ██████ |
| OpenAI | 100 | ████ |
| Mistral | 100 | ████ |
| Meta | 100 | ████ |
| NVIDIA | 100 | ████ |
| OpenRouter | 15 | █ |
| Total | 1,465 | |

Hugging Face, Lovable, Firecrawl, Tavily and Mistral Pro have separate allowances. No conversion to dollar value is assumed.

## 9. Proposed delivery sequence

```mermaid
flowchart LR
    A["Dec 3-4: Gym and baseline"] --> B["Dec 5-6: SFT smoke run"]
    B --> C["Dec 7-8: Optional RL"]
    C --> D["Dec 9: Held-out evaluation"]
    D --> E["Dec 10: Submission target"]
    F["Product: Admin and discovery"] --> G["Website and voice onboarding"]
    G --> H["Eligible outreach and social delivery"]
    H --> I["Retention and inbound growth"]
```

Competition dates are the proposed sprint targets from the roadmap, subject to organizer confirmation. Commercial work is a separate workstream funded with separately permitted resources. No diagram indicates that a component is complete.
