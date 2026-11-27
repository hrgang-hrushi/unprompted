package com.unprompted.source;

import com.unprompted.exception.SourceUnavailableException;
import com.unprompted.model.Resource;

import java.util.ArrayList;

/**
 * Anything Unprompted can search: a website's API or a built-in list.
 *
 * CONCEPT: Interfaces + Polymorphism — SearchService keeps an ArrayList&lt;ContentSource&gt; and
 * calls search() on each one without knowing (or caring) whether it is GitHub or Stack Overflow.
 * Adding a sixth source means writing one new class; SearchService doesn't change.
 */
public interface ContentSource {

    /** Friendly name shown in the UI and in warnings, e.g. "GitHub". */
    String getName();

    /**
     * Finds up to {@code limit} resources that match the query.
     *
     * @throws SourceUnavailableException if the source can't be reached right now
     */
    ArrayList<Resource> search(String query, int limit) throws SourceUnavailableException;
}
