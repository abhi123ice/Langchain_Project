import { useMemo } from 'react';
import { BookOpen, ExternalLink } from 'lucide-react';
import { motion } from 'framer-motion';

const COMMON_RESOURCES = {
  performance: {
    title: 'Big-O Cheat Sheet',
    url: 'https://www.bigocheatsheet.com/',
    source: 'Big-O Cheat Sheet',
    description: 'Quick reference for time and space complexity tradeoffs.',
  },
  security: {
    title: 'OWASP Top 10',
    url: 'https://owasp.org/www-project-top-ten/',
    source: 'OWASP',
    description: 'Common security risks and secure coding priorities.',
  },
};

const LANGUAGE_RESOURCES = {
  python: {
    fundamentals: {
      title: 'Python Tutorial',
      url: 'https://docs.python.org/3/tutorial/',
      source: 'Python Docs',
      description: 'Official tutorial covering syntax, functions, control flow, and modules.',
    },
    exceptions: {
      title: 'Errors and Exceptions',
      url: 'https://docs.python.org/3/tutorial/errors.html',
      source: 'Python Docs',
      description: 'How to raise, catch, and reason about Python runtime errors.',
    },
    collections: {
      title: 'Data Structures',
      url: 'https://docs.python.org/3/tutorial/datastructures.html',
      source: 'Python Docs',
      description: 'Lists, dictionaries, indexing, membership, and safe access patterns.',
    },
    scope: {
      title: 'Python Execution Model',
      url: 'https://docs.python.org/3/reference/executionmodel.html',
      source: 'Python Docs',
      description: 'Name resolution, scopes, bindings, and common NameError causes.',
    },
  },
  javascript: {
    fundamentals: {
      title: 'JavaScript Guide',
      url: 'https://developer.mozilla.org/en-US/docs/Web/JavaScript/Guide',
      source: 'MDN',
      description: 'Core JavaScript concepts including functions, flow, objects, and errors.',
    },
    exceptions: {
      title: 'Control Flow and Error Handling',
      url: 'https://developer.mozilla.org/en-US/docs/Web/JavaScript/Guide/Control_flow_and_error_handling',
      source: 'MDN',
      description: 'Covers exceptions, try/catch, and defensive control flow.',
    },
    collections: {
      title: 'Indexed Collections',
      url: 'https://developer.mozilla.org/en-US/docs/Web/JavaScript/Guide/Indexed_collections',
      source: 'MDN',
      description: 'Arrays, indexing, iteration, and collection safety patterns.',
    },
    scope: {
      title: 'Functions',
      url: 'https://developer.mozilla.org/en-US/docs/Web/JavaScript/Guide/Functions',
      source: 'MDN',
      description: 'Function scope, closures, parameters, and undefined-variable pitfalls.',
    },
  },
  typescript: {
    fundamentals: {
      title: 'TypeScript Handbook',
      url: 'https://www.typescriptlang.org/docs/handbook/intro.html',
      source: 'TypeScript Docs',
      description: 'Official guide for TypeScript language concepts and tooling.',
    },
    exceptions: {
      title: 'Narrowing',
      url: 'https://www.typescriptlang.org/docs/handbook/2/narrowing.html',
      source: 'TypeScript Docs',
      description: 'Safer control flow, guards, and avoiding runtime type errors.',
    },
    collections: {
      title: 'Everyday Types',
      url: 'https://www.typescriptlang.org/docs/handbook/2/everyday-types.html',
      source: 'TypeScript Docs',
      description: 'Arrays, objects, unions, and access patterns with strong typing.',
    },
    scope: {
      title: 'Functions',
      url: 'https://www.typescriptlang.org/docs/handbook/2/functions.html',
      source: 'TypeScript Docs',
      description: 'Function parameters, return types, overloads, and safer APIs.',
    },
  },
  java: {
    fundamentals: {
      title: 'The Java Tutorials',
      url: 'https://docs.oracle.com/javase/tutorial/',
      source: 'Oracle',
      description: 'Official Java learning path for syntax, classes, collections, and control flow.',
    },
    exceptions: {
      title: 'Exceptions',
      url: 'https://docs.oracle.com/javase/tutorial/essential/exceptions/',
      source: 'Oracle',
      description: 'Checked/unchecked exceptions, try/catch, and best practices.',
    },
    collections: {
      title: 'Collections',
      url: 'https://docs.oracle.com/javase/tutorial/collections/',
      source: 'Oracle',
      description: 'Lists, maps, iteration, and safe lookup/indexing patterns.',
    },
    scope: {
      title: 'Classes and Objects',
      url: 'https://docs.oracle.com/javase/tutorial/java/javaOO/',
      source: 'Oracle',
      description: 'Variables, methods, visibility, and object-oriented structure.',
    },
  },
  cpp: {
    fundamentals: {
      title: 'C++ Language Reference',
      url: 'https://en.cppreference.com/w/cpp/language',
      source: 'cppreference',
      description: 'Reference for C++ syntax, semantics, and core language features.',
    },
    exceptions: {
      title: 'Exception Handling',
      url: 'https://en.cppreference.com/w/cpp/language/exceptions',
      source: 'cppreference',
      description: 'C++ try/catch, exception safety, and failure handling.',
    },
    collections: {
      title: 'std::vector',
      url: 'https://en.cppreference.com/w/cpp/container/vector',
      source: 'cppreference',
      description: 'Sequence containers, indexing behavior, and safe access considerations.',
    },
    scope: {
      title: 'Scope',
      url: 'https://en.cppreference.com/w/cpp/language/scope',
      source: 'cppreference',
      description: 'Name lookup, lifetime, and variable visibility in C++.',
    },
  },
  csharp: {
    fundamentals: {
      title: 'C# Documentation',
      url: 'https://learn.microsoft.com/en-us/dotnet/csharp/',
      source: 'Microsoft Learn',
      description: 'Official C# docs for syntax, classes, collections, async, and tooling.',
    },
    exceptions: {
      title: 'Exceptions and Error Handling',
      url: 'https://learn.microsoft.com/en-us/dotnet/csharp/fundamentals/exceptions/',
      source: 'Microsoft Learn',
      description: 'How C# handles exceptions and error propagation.',
    },
    collections: {
      title: 'Collections',
      url: 'https://learn.microsoft.com/en-us/dotnet/csharp/programming-guide/concepts/collections',
      source: 'Microsoft Learn',
      description: 'Lists, dictionaries, iteration, and collection APIs in C#.',
    },
    scope: {
      title: 'Methods',
      url: 'https://learn.microsoft.com/en-us/dotnet/csharp/programming-guide/classes-and-structs/methods',
      source: 'Microsoft Learn',
      description: 'Parameters, locals, return values, and method structure.',
    },
  },
  go: {
    fundamentals: {
      title: 'A Tour of Go',
      url: 'https://go.dev/tour/list',
      source: 'Go',
      description: 'Core Go syntax, control flow, functions, slices, and maps.',
    },
    exceptions: {
      title: 'Errors are Values',
      url: 'https://go.dev/blog/errors-are-values',
      source: 'Go Blog',
      description: 'Idiomatic Go error handling and defensive patterns.',
    },
    collections: {
      title: 'Effective Go',
      url: 'https://go.dev/doc/effective_go',
      source: 'Go',
      description: 'Covers slices, maps, loops, functions, and production-quality Go style.',
    },
    scope: {
      title: 'Blocks',
      url: 'https://go.dev/ref/spec#Blocks',
      source: 'Go Spec',
      description: 'Variable scope, declarations, and visibility rules in Go.',
    },
  },
  rust: {
    fundamentals: {
      title: 'The Rust Book',
      url: 'https://doc.rust-lang.org/book/',
      source: 'Rust Docs',
      description: 'Official Rust guide for ownership, control flow, errors, and collections.',
    },
    exceptions: {
      title: 'Error Handling',
      url: 'https://doc.rust-lang.org/book/ch09-00-error-handling.html',
      source: 'Rust Docs',
      description: 'Result, panic, and robust error handling in Rust.',
    },
    collections: {
      title: 'Common Collections',
      url: 'https://doc.rust-lang.org/book/ch08-00-common-collections.html',
      source: 'Rust Docs',
      description: 'Vectors, strings, hash maps, and safe access patterns.',
    },
    scope: {
      title: 'Understanding Ownership',
      url: 'https://doc.rust-lang.org/book/ch04-00-understanding-ownership.html',
      source: 'Rust Docs',
      description: 'Bindings, scope, borrowing, and lifetime basics.',
    },
  },
};

function normalizeText(value) {
  return String(value || '').toLowerCase();
}

function inferTopics(language, issues, report) {
  const text = [
    ...(Array.isArray(issues) ? issues.flatMap((issue) => [issue?.type, issue?.title, issue?.explanation, issue?.description, issue?.fix]) : []),
    report?.overview?.summary,
    report?.ai_review?.summary,
  ]
    .map(normalizeText)
    .join(' ');

  const topics = new Set(['fundamentals']);

  if (/exception|error handling|zero.?division|runtime|try|catch|panic|raise|throw/.test(text)) {
    topics.add('exceptions');
  }
  if (/index|keyerror|dictionary|list|array|vector|map|collection|out of bounds/.test(text)) {
    topics.add('collections');
  }
  if (/nameerror|undefined|scope|binding|variable|reference|closure/.test(text)) {
    topics.add('scope');
  }
  if (/performance|complexity|optimi|bottleneck|nested loop/.test(text)) {
    topics.add('performance');
  }
  if (/security|injection|unsafe|vulnerab|validation|sanitize|secret/.test(text)) {
    topics.add('security');
  }

  if (!LANGUAGE_RESOURCES[language]) {
    topics.add('performance');
  }

  return Array.from(topics);
}

export default function LearningResources({ language, issues, report }) {
  const resources = useMemo(() => {
    const topics = inferTopics(language, issues, report);
    const languageSet = LANGUAGE_RESOURCES[language] || {};

    const collected = topics.flatMap((topic) => {
      const item = languageSet[topic] || COMMON_RESOURCES[topic];
      if (!item) return [];
      return [{ ...item, topic }];
    });

    const seen = new Set();
    return collected.filter((item) => {
      if (seen.has(item.url)) return false;
      seen.add(item.url);
      return true;
    }).slice(0, 6);
  }, [language, issues, report]);

  if (resources.length === 0) {
    return null;
  }

  return (
    <motion.section initial={{ opacity: 0 }} animate={{ opacity: 1 }} transition={{ delay: 0.15 }} className="card p-6">
      <div className="flex items-center gap-2 mb-4">
        <BookOpen size={18} className="text-emerald-400" />
        <h3 className="subsection-title mb-0">Recommended Reading</h3>
      </div>

      <p className="text-sm text-slate-400 mb-4">
        Curated references for {String(language || 'your language').toUpperCase()} based on the topics detected in this analysis.
      </p>

      <div className="grid md:grid-cols-2 gap-3">
        {resources.map((resource) => (
          <a
            key={resource.url}
            href={resource.url}
            target="_blank"
            rel="noreferrer"
            className="bg-slate-900/70 border border-slate-700 rounded-lg p-4 hover:border-emerald-500 transition-colors"
          >
            <div className="flex items-start justify-between gap-3 mb-2">
              <div>
                <p className="text-sm font-semibold text-slate-100">{resource.title}</p>
                <p className="text-xs text-emerald-300 uppercase tracking-wide mt-1">{resource.source}</p>
              </div>
              <ExternalLink size={16} className="text-slate-400 flex-shrink-0" />
            </div>
            <p className="text-sm text-slate-300 leading-6">{resource.description}</p>
          </a>
        ))}
      </div>
    </motion.section>
  );
}