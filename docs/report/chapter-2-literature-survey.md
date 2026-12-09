# Chapter 2: Literature Survey (DRAFT OUTLINE)

> Outline prepared 7 Dec 2026 as a starting point. **This chapter must be written in your own words.** Every reference below is a real, well-known work, but open each one, check the details (authors, year, venue, page numbers), add it to Zotero, and add your own findings. Aim for 10–15 sources: the core ones below plus 4–8 papers or apps you find on civic issue reporting in India.

## 2.1 Civic issue reporting platforms

What to cover: how citizens report problems today, and what existing apps do well or badly (photo, location, tracking, duplicates, prioritisation).

- Swachhata app (Ministry of Housing and Urban Affairs, Swachh Bharat Mission Urban): citizen complaints about sanitation, with photo and location. Check its features at https://sbmurban.org/
- City grievance portals, for example the Greater Chennai Corporation's grievance system (https://chennaicorporation.gov.in/).
- International examples to look up: FixMyStreet (mySociety, UK) and SeeClickFix (US), both of which publish reports on a map.
- **Gap to state:** these platforms collect reports, but a person still classifies, de-duplicates and prioritises each one, and urgency near schools or hospitals is not considered automatically.

## 2.2 Image classification without training data

- Radford, A. et al. (2021). *Learning Transferable Visual Models From Natural Language Supervision.* Proceedings of the 38th International Conference on Machine Learning (ICML). This is the CLIP paper: contrastive image-text training, zero-shot classification with text prompts, and prompt ensembling.
- Dosovitskiy, A. et al. (2021). *An Image is Worth 16x16 Words: Transformers for Image Recognition at Scale.* ICLR 2021. The Vision Transformer (ViT) behind CLIP ViT-B/32.
- Points to make: why zero-shot suits this project (no labelled dataset, 6 categories plus a catch-all); its known weakness, over-confidence, which this project handles with a softer logit scale and a 0.45 threshold (issues log #6).

## 2.3 Text similarity and duplicate detection

- Reimers, N. and Gurevych, I. (2019). *Sentence-BERT: Sentence Embeddings using Siamese BERT-Networks.* EMNLP-IJCNLP 2019. Sentence embeddings compared with cosine similarity.
- Wang, W. et al. (2020). *MiniLM: Deep Self-Attention Distillation for Task-Agnostic Compression of Pre-Trained Transformers.* NeurIPS 2020. The small model family that all-MiniLM-L6-v2 comes from.
- Points to make: duplicates are decided by space (100 m), time (72 h) and similarity (photo or text), which is cheaper and easier to explain than a trained classifier.

## 2.4 Retrieval-augmented recommendations

- Lewis, P. et al. (2020). *Retrieval-Augmented Generation for Knowledge-Intensive NLP Tasks.* NeurIPS 2020. Retrieval of documents to ground a model's output.
- Points to make: this project uses only the retrieval half. It chooses a curated, cited entry instead of generating text, so a recommendation can never be made up (hallucination). ChromaDB serves as the vector store.

## 2.5 Prioritisation and explainability

- Look up: multi-criteria decision analysis (weighted-sum model) as used in public-sector triage.
- Look up one paper on explainable AI for decision support, for example Ribeiro, M. T., Singh, S. and Guestrin, C. (2016), *"Why Should I Trust You?": Explaining the Predictions of Any Classifier*, KDD 2016 (LIME), as a contrast: this project's priority is transparent by design, so no post-hoc explanation is needed.

## 2.6 Regulatory context (India)

- Solid Waste Management Rules, 2016 (Ministry of Environment, Forest and Climate Change): duties of generators and local bodies, and the ban on open burning.
- Plastic Waste Management Rules, 2016, and the 2021 amendment that banned identified single-use plastic items from 1 July 2022.
- Bio-Medical Waste Management Rules, 2016, and Construction and Demolition Waste Management Rules, 2016.
- These rules are also the sources of several knowledge-base entries (`ai-service/knowledge_base/kb.json`).

## 2.7 Summary of gaps addressed

Write a short table: *existing approach | limitation | how EcoResolve AI addresses it*. For example: manual triage → slow → AI category, duplicate check and priority with reviewer override; unstructured complaints → no evidence → required photo and GPS pin; no feedback → citizen unaware → status history and PDF.
