package com.unprompted.source;

import com.unprompted.model.Documentation;
import com.unprompted.model.Resource;
import com.unprompted.util.Text;

import java.util.ArrayList;

/**
 * A hand-picked, built-in list of official documentation. It needs no internet, so it always
 * works — even when every other source is down.
 *
 * <p>Each entry has a list of keywords; a query matches an entry when any of its words
 * appears in the entry's keywords, title or framework name.</p>
 */
public class DocsSource implements ContentSource {

    /** One curated docs page plus the words that should find it. */
    private static class DocEntry {
        final String title;
        final String url;
        final String framework;
        final String summary;
        final String author;
        final String[] keywords;

        DocEntry(String title, String url, String framework, String author, String summary, String keywords) {
            this.title = title;
            this.url = url;
            this.framework = framework;
            this.author = author;
            this.summary = summary;
            this.keywords = keywords.split(" ");
        }
    }

    // CONCEPT: Collections — the whole catalogue lives in one ArrayList.
    private final ArrayList<DocEntry> entries = new ArrayList<>();

    public DocsSource() {
        add("MDN Web Docs: JavaScript Guide", "https://developer.mozilla.org/en-US/docs/Web/JavaScript/Guide",
                "JavaScript", "Mozilla", "Mozilla's step-by-step guide to the JavaScript language, from grammar and types to promises and modules.",
                "javascript js es6 promises async await modules closures web frontend");
        add("MDN Web Docs: HTML elements reference", "https://developer.mozilla.org/en-US/docs/Web/HTML/Element",
                "HTML", "Mozilla", "Every HTML element, what it means and when to use it — the cure for div soup.",
                "html elements semantic markup forms accessibility web");
        add("MDN Web Docs: CSS reference", "https://developer.mozilla.org/en-US/docs/Web/CSS/Reference",
                "CSS", "Mozilla", "The complete CSS reference: properties, selectors, flexbox, grid and more.",
                "css flexbox grid styles selectors layout responsive animation");
        add("MDN Web Docs: Using the Fetch API", "https://developer.mozilla.org/en-US/docs/Web/API/Fetch_API/Using_Fetch",
                "Web APIs", "Mozilla", "How to make HTTP requests from the browser with fetch(), handle JSON and deal with errors.",
                "fetch http api request json cors javascript ajax");
        add("MDN Web Docs: Accessibility", "https://developer.mozilla.org/en-US/docs/Web/Accessibility",
                "Web", "Mozilla", "Practical guidance for making websites usable by everyone, including keyboard and screen-reader users.",
                "accessibility a11y aria screen reader keyboard wcag");
        add("Java SE 17 API Specification", "https://docs.oracle.com/en/java/javase/17/docs/api/index.html",
                "Java", "Oracle", "The official reference for every class in the Java standard library, including java.util collections.",
                "java jdk api arraylist hashmap collections string javadoc oop");
        add("The Java Tutorials: Exceptions", "https://docs.oracle.com/javase/tutorial/essential/exceptions/",
                "Java", "Oracle", "Oracle's lesson on throwing and catching exceptions, checked vs unchecked, and try-with-resources.",
                "java exception exceptions try catch finally throw error handling");
        add("The Java Tutorials: Object-Oriented Programming Concepts", "https://docs.oracle.com/javase/tutorial/java/concepts/",
                "Java", "Oracle", "Objects, classes, inheritance, interfaces and packages explained from the ground up.",
                "java oop object objects class classes inheritance interface polymorphism");
        add("The Java Tutorials: Collections", "https://docs.oracle.com/javase/tutorial/collections/",
                "Java", "Oracle", "How the Java Collections Framework works: List, Set, Map and the algorithms around them.",
                "java collections arraylist list map hashmap set iterator");
        add("Python 3 Documentation", "https://docs.python.org/3/",
                "Python", "Python Software Foundation", "The official Python docs: tutorial, library reference and language reference.",
                "python python3 pip library stdlib");
        add("The Python Tutorial", "https://docs.python.org/3/tutorial/index.html",
                "Python", "Python Software Foundation", "The official beginner-friendly tour of Python's core features.",
                "python tutorial beginner lists dictionaries functions classes");
        add("React: Quick Start", "https://react.dev/learn",
                "React", "Meta", "The official introduction to React components, props, state and hooks.",
                "react jsx components hooks state props frontend");
        add("React Reference: Built-in Hooks", "https://react.dev/reference/react/hooks",
                "React", "Meta", "Every built-in React hook — useState, useEffect, useMemo and friends — with rules and pitfalls.",
                "react hooks usestate useeffect usememo usecallback useref");
        add("React Server Components", "https://react.dev/reference/rsc/server-components",
                "React", "Meta", "What Server Components are, how they render and how they differ from Client Components.",
                "react server components rsc nextjs ssr");
        add("Next.js Documentation", "https://nextjs.org/docs",
                "Next.js", "Vercel", "Official docs for the Next.js React framework: routing, data fetching, rendering and deployment.",
                "nextjs next react ssr routing vercel app router");
        add("Node.js Documentation", "https://nodejs.org/docs/latest/api/",
                "Node.js", "OpenJS Foundation", "The API reference for Node.js: fs, http, streams, events and more.",
                "node nodejs javascript server npm express backend fs http");
        add("Express: Getting started", "https://expressjs.com/en/starter/installing.html",
                "Express", "OpenJS Foundation", "Install Express and build a first web server with routing and middleware.",
                "express node nodejs server routing middleware api backend");
        add("TypeScript Handbook", "https://www.typescriptlang.org/docs/handbook/intro.html",
                "TypeScript", "Microsoft", "The official guide to TypeScript's type system, from everyday types to generics.",
                "typescript ts types generics interfaces javascript");
        add("Spring Boot Reference Documentation", "https://docs.spring.io/spring-boot/index.html",
                "Spring Boot", "VMware", "Official reference for building production-ready Java applications with Spring Boot.",
                "spring springboot java rest api backend dependency injection");
        add("Django Documentation", "https://docs.djangoproject.com/en/stable/",
                "Django", "Django Software Foundation", "Official docs for Django, the batteries-included Python web framework.",
                "django python web backend orm models views");
        add("Flask Documentation", "https://flask.palletsprojects.com/",
                "Flask", "Pallets", "Official docs for Flask, a small and flexible Python web framework.",
                "flask python web backend api routes");
        add("FastAPI Documentation", "https://fastapi.tiangolo.com/",
                "FastAPI", "FastAPI", "Build Python APIs with type hints, automatic validation and interactive docs.",
                "fastapi python api rest backend pydantic async");
        add("Git Documentation", "https://git-scm.com/doc",
                "Git", "Git project", "The official Git reference manual and the free Pro Git book.",
                "git github version control commit branch merge rebase");
        add("GitHub Docs: About pull requests", "https://docs.github.com/en/pull-requests/collaborating-with-pull-requests/proposing-changes-to-your-work-with-pull-requests/about-pull-requests",
                "GitHub", "GitHub", "How pull requests work and how to review code with your team.",
                "github pull request pr review collaboration git");
        add("PostgreSQL Documentation", "https://www.postgresql.org/docs/current/",
                "PostgreSQL", "PostgreSQL Global Development Group", "The official manual for PostgreSQL: SQL, indexes, transactions and administration.",
                "postgres postgresql sql database index query");
        add("SQLite Documentation", "https://www.sqlite.org/docs.html",
                "SQLite", "SQLite", "Official docs for SQLite, the small embedded SQL database.",
                "sqlite sql database embedded");
        add("Docker Docs: Get started", "https://docs.docker.com/get-started/",
                "Docker", "Docker", "Learn containers: images, Dockerfiles, volumes and Compose.",
                "docker container containers dockerfile compose devops deploy");
        add("Kubernetes Documentation", "https://kubernetes.io/docs/home/",
                "Kubernetes", "CNCF", "Official docs for running containers at scale with Kubernetes.",
                "kubernetes k8s containers devops cluster deploy");
        add("Tailwind CSS Documentation", "https://tailwindcss.com/docs",
                "Tailwind CSS", "Tailwind Labs", "Official docs for the utility-first CSS framework.",
                "tailwind tailwindcss css utility styles frontend");
        add("Vue.js Guide", "https://vuejs.org/guide/introduction.html",
                "Vue", "Vue team", "The official guide to Vue components, reactivity and the Composition API.",
                "vue vuejs frontend components reactivity");
        add("Svelte Docs", "https://svelte.dev/docs",
                "Svelte", "Svelte team", "Official docs for Svelte and SvelteKit.",
                "svelte sveltekit frontend components");
        add("Rust: The Book", "https://doc.rust-lang.org/book/",
                "Rust", "Rust project", "The Rust Programming Language — the official book on ownership, borrowing and more.",
                "rust ownership borrowing cargo");
        add("Go Documentation", "https://go.dev/doc/",
                "Go", "Google", "Official Go docs, tutorials and the language specification.",
                "go golang goroutines");
        add("OpenAI API Documentation", "https://platform.openai.com/docs/overview",
                "OpenAI API", "OpenAI", "Official docs for the OpenAI API: models, responses, embeddings, tools and safety best practices.",
                "openai gpt chatgpt api llm ai embeddings prompt prompting");
        add("Anthropic Claude Documentation", "https://docs.anthropic.com/en/docs/welcome",
                "Claude API", "Anthropic", "Official docs for building with Claude: Messages API, tool use, prompt engineering and agents.",
                "anthropic claude api llm ai prompt prompting agents tools mcp");
        add("Prompt engineering overview (Anthropic)", "https://docs.anthropic.com/en/docs/build-with-claude/prompt-engineering/overview",
                "Claude API", "Anthropic", "Official, practical techniques for writing clear prompts — and testing whether they work.",
                "prompt prompting prompts engineering llm ai claude");
        add("Model Context Protocol Documentation", "https://modelcontextprotocol.io/docs/getting-started/intro",
                "MCP", "Model Context Protocol", "The official spec and guides for MCP, the open protocol that connects AI apps to tools and data.",
                "mcp model context protocol agents tools ai server");
        add("Google Gemini API Documentation", "https://ai.google.dev/gemini-api/docs",
                "Gemini API", "Google", "Official docs for building with Google's Gemini models.",
                "gemini google ai llm api");
        add("Hugging Face Transformers Documentation", "https://huggingface.co/docs/transformers/index",
                "Transformers", "Hugging Face", "Official docs for the Transformers library: load, fine-tune and run open models.",
                "huggingface transformers llm model models fine-tuning pytorch ai");
        add("PyTorch Tutorials", "https://pytorch.org/tutorials/",
                "PyTorch", "PyTorch Foundation", "Official PyTorch tutorials, from tensors to training your first neural network.",
                "pytorch torch machine learning ml deep neural network ai");
        add("scikit-learn User Guide", "https://scikit-learn.org/stable/user_guide.html",
                "scikit-learn", "scikit-learn developers", "The official guide to classic machine learning in Python.",
                "sklearn scikit-learn machine learning ml python classification regression");
        add("OWASP Top 10", "https://owasp.org/www-project-top-ten/",
                "Security", "OWASP Foundation", "The ten most critical web application security risks — check AI-written code against them.",
                "security owasp xss sql injection auth vulnerability secure");
        add("Web.dev: Learn Performance", "https://web.dev/learn/performance",
                "Web", "Google", "A free course on making websites load fast and feel smooth.",
                "performance web vitals speed lighthouse frontend");
        add("JUnit 5 User Guide", "https://junit.org/junit5/docs/current/user-guide/",
                "JUnit", "JUnit team", "Official guide to writing and running tests in Java with JUnit 5.",
                "junit java test testing unit tests");
        add("pytest Documentation", "https://docs.pytest.org/en/stable/",
                "pytest", "pytest-dev", "Official docs for pytest, the most popular Python testing tool.",
                "pytest python test testing unit tests");
        add("Jest: Getting Started", "https://jestjs.io/docs/getting-started",
                "Jest", "OpenJS Foundation", "Official docs for testing JavaScript with Jest.",
                "jest javascript test testing unit tests react");
    }

    private void add(String title, String url, String framework, String author, String summary, String keywords) {
        entries.add(new DocEntry(title, url, framework, author, summary, keywords));
    }

    @Override
    public String getName() {
        return "Official Docs";
    }

    /** Never throws: the list is built in, so there is nothing to fail. */
    @Override
    public ArrayList<Resource> search(String query, int limit) {
        ArrayList<String> words = Text.keywords(query);
        ArrayList<Resource> results = new ArrayList<>();
        // Entries matching more query words come first.
        for (int wanted = words.size(); wanted >= 1 && results.size() < limit; wanted--) {
            for (DocEntry entry : entries) {
                if (results.size() >= limit) {
                    break;
                }
                if (countMatches(entry, words) == wanted) {
                    results.add(toDocumentation(entry));
                }
            }
        }
        return results;
    }

    /** How many query words this entry matches. */
    private static int countMatches(DocEntry entry, ArrayList<String> words) {
        int matches = 0;
        for (String word : words) {
            boolean hit = Text.containsWord(entry.title, word) || Text.containsWord(entry.framework, word);
            for (String keyword : entry.keywords) {
                if (keyword.equals(word)) {
                    hit = true;
                }
            }
            if (hit) {
                matches++;
            }
        }
        return matches;
    }

    private Documentation toDocumentation(DocEntry entry) {
        ArrayList<String> tags = new ArrayList<>();
        for (int i = 0; i < entry.keywords.length && tags.size() < 4; i++) {
            tags.add(entry.keywords[i]);
        }
        return new Documentation("docs-" + Text.slug(entry.title), entry.title, entry.url, getName(),
                entry.summary, entry.author, null, tags, 0, entry.framework, true);
    }
}
