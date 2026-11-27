# CSC 151 Final Project Proposal

**Project title:** Unprompted — the human layer for AI-built projects

**Group members**
1. Khadijah Adegbite
2. Hrushikesh Gangala
3. Josh Banares Lacara

## Description of the Application

A community-driven platform designed for vibe coders to improve their AI-generated projects
and make them less reliant on AI-generated content. The platform helps developers find
reliable information, discover AI-related news, and access organized online resources to
make their projects more original, accurate, and human-driven.

## Major Features

- **AI News:** Displays the latest news, updates, and developments in artificial intelligence.
- **Online Data Collection ("Distill"):** Collects information from online sources and
  organizes it into a cleaner, more readable, structured format.
- **Developer-Specific Search Engine:** A search engine designed specifically for vibe coders
  to find coding resources, tutorials, documentation, and solutions.
- **Resource Organization ("Library"):** Allows users to save, categorize, and revisit
  useful resources for their projects.
- **Community Sharing:** Allows developers to share resources, discoveries, and project
  improvements with other users.

## Java Concepts

**Classes and Objects:** Classes such as `User`, `Resource`, `NewsArticle`, `SavedResource`
and `CommunityPost` represent the parts of the application, each with its own attributes and
methods for managing user information, AI news and collected online resources.

**Exception Handling:** A custom exception hierarchy (`UnpromptedException` and subclasses
such as `SourceUnavailableException` and `InvalidInputException`) plus try-catch blocks
keeps the application from crashing when an online source can't be reached, an article
can't be retrieved, or search input is invalid. The user sees a clear message instead.

**Additional Concept 1 – Inheritance and Polymorphism:** `NewsArticle`, `Tutorial`,
`Documentation`, `Discussion` and `Repository` inherit from an abstract `Resource` class.
Polymorphism lets the application process and display every resource type through the same
methods while each type behaves differently. A `ContentSource` interface is implemented by
each online source (Hacker News, DEV, GitHub, Stack Overflow, official docs).

**Additional Concept 2 – Collections (ArrayList):** `ArrayList`s store and manage the AI
news articles, search results, saved resources, community posts and user-submitted links, so
items can be added, removed and organized as users interact with the platform.
