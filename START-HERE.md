# Urban Heat Lab — start here

This package commissions an English-language Urban Heat Islands web application for a 24-hour, in-person hackathon with internet access. It contains implementation instructions. The application is to be built by the agents using this folder in Antigravity.

**Organizer materials have not arrived. Build the complete adaptable demo now, then integrate the real brief and resources when the owner provides them.** Materials may be a list of websites, catalogs, documentation and APIs, downloadable datasets, or a mixture. Their format, city and analytical content are unknown.

Urban Heat Lab is a provisional English working title. The confirmed palette is graphite, light gray and warm coral-orange. The product and its speaking assistant use English throughout.

## Read and work in this order

1. Read [MASTER-PROMPT.md](MASTER-PROMPT.md).
2. Read every document in `brief/`, [research/RESOURCES.md](research/RESOURCES.md), and [qa/ACCEPTANCE.md](qa/ACCEPTANCE.md).
3. Read [handoff/STATUS.md](handoff/STATUS.md) and [handoff/FEATURE-MATRIX.md](handoff/FEATURE-MATRIX.md).
4. Sonnet 5.5 follows [agents/01-SONNET.md](agents/01-SONNET.md).
5. After Sonnet's handoff, Gemini Hydrogen follows [agents/02-HYDROGEN.md](agents/02-HYDROGEN.md).
6. When organizer materials arrive, the active agent follows [agents/03-MATERIALS-ARRIVAL.md](agents/03-MATERIALS-ARRIVAL.md).

The model names above refer to the owner's Antigravity selector. The owner reports a substantially larger Hydrogen allowance. Plan around a focused Sonnet foundation and a larger Hydrogen implementation phase. Argon may become available later. Completion must be achievable with the two designated agents.

## First message to Sonnet

```text
Work in the attached Urban-Heat-Lab folder. Read START-HERE.md, MASTER-PROMPT.md, all brief files, research/RESOURCES.md, qa/ACCEPTANCE.md, both handoff files, and agents/01-SONNET.md. Implement the Sonnet foundation milestone and verify a real end-to-end flow. Official hackathon materials have not arrived. Build an explicitly labeled demo with replaceable data and a source-ingestion workflow. Use English throughout, Groq for the assistant, server-side Edge TTS for current testing, and a Quaternius-based 3D creature with pointer gaze and audio-driven speech. Prepare the ElevenLabs adapter for a later explicit owner switch. Keep inference and speech generation on servers. Checkpoint the handoff after each milestone so Hydrogen can continue immediately, even if your quota ends. Complete your assigned milestone, update the feature matrix and handoff with actual evidence, then tell me to switch to Hydrogen.
```

## Message to Hydrogen

```text
Continue in the same Urban-Heat-Lab folder. Read START-HERE.md, MASTER-PROMPT.md, all brief files, research/RESOURCES.md, qa/ACCEPTANCE.md, both agent assignments and both handoff files. Follow agents/02-HYDROGEN.md. Inspect and run the existing implementation before editing. Complete unfinished foundation work, then implement every feature in the agreed feature matrix, test the rendered desktop/mobile app, fix recoverable failures, and update the handoff. Official organizer materials are still pending. Finish and verify everything possible with clearly labeled demo data, and keep real-data adaptation ready. Edge TTS is the active test voice provider. Switch to ElevenLabs only after my explicit instruction. At the end of the verified pre-material build, ask me to send the organizer's brief and resources when available. Record any genuine external blocker precisely and continue all independent work.
```

## If Sonnet stops early

Use the Hydrogen message above and prepend this sentence.

```text
Sonnet's quota ended early. Recover from the actual files and handoff. Complete missing foundation work before advancing, preserving working features and the agreed design.
```

## When materials arrive

```text
The organizer's real brief and resources are now attached or linked. Read agents/03-MATERIALS-ARRIVAL.md and the existing handoff. Analyze every supplied resource, integrate the usable data, adapt the product to the brief, replace demo results wherever supported, and add useful features justified by these materials. Recalculate statistics and refresh the assistant knowledge, citations, reports and caches. Implement and verify the changes, record remaining source limitations, and explain what changed and why.
```

## Later voice switch

```text
Switch the active TTS provider from Edge TTS to ElevenLabs using my selected saved voice. Obtain the voice ID and server-side credential through the configured environment. Verify English speech, streaming or sentence playback, interruption, subtitles, lip movement and usage accounting. Update handoff/STATUS.md with the tested provider and voice. Keep provider selection owner-controlled.
```

Proceed autonomously through routine implementation, package installation and recoverable errors. If a credential or externally inaccessible resource blocks a specific integration, complete the independent work and describe the exact dependency. A simulated integration must be labeled in the development record.
