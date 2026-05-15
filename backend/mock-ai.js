// mock-ai.js — Mock Google Gemini AI responses

function generateMockEvaluation(question, rubric) {
  const totalPoints = rubric.reduce((sum, r) => sum + (Number(r.points) || 0), 0);
  const score = Math.floor(totalPoints * (0.6 + Math.random() * 0.35));

  return {
    score: `${score}/${totalPoints}`,
    evaluation: `The submission demonstrates a solid understanding of "${question}".`,
    mistakes: [
      'Some concepts could be explained in greater depth',
      'Consider adding more real-world examples',
      'Minor structural improvements would strengthen the argument',
    ].slice(0, 1 + Math.floor(Math.random() * 2)),
    feedback: `Overall, this is a well-structured response to "${question}". The key concepts are covered adequately. To improve, consider providing more detailed examples and deeper analysis of edge cases. The writing is clear and demonstrates good comprehension of the material.`,
  };
}

function generateMockAssignment(topic, assignmentType, totalMarks) {
  const marks = totalMarks || 10;
  return {
    question: `${assignmentType || 'Assignment'}: Provide a comprehensive analysis of ${topic}. Include relevant examples, theoretical foundations, and practical applications. Your response should demonstrate critical thinking and deep understanding of the subject matter.`,
    rubric: [
      { criterion: 'Understanding of core concepts', points: Math.ceil(marks * 0.3) },
      { criterion: 'Quality of examples provided', points: Math.ceil(marks * 0.25) },
      { criterion: 'Critical analysis and reasoning', points: Math.ceil(marks * 0.25) },
      { criterion: 'Clarity and structure of writing', points: marks - Math.ceil(marks * 0.3) - Math.ceil(marks * 0.25) - Math.ceil(marks * 0.25) + Math.ceil(marks * 0.2) },
    ],
    modelAnswer: `A comprehensive analysis of ${topic} should begin with a clear definition and historical context. ${topic} is a fundamental concept that has evolved significantly over time.\n\nKey aspects to cover:\n1. Theoretical foundations and principles\n2. Practical applications in real-world scenarios\n3. Current trends and future developments\n4. Challenges and limitations\n\nA strong response will synthesize these elements into a coherent narrative that demonstrates both breadth and depth of understanding.`,
  };
}

function generateMockAnalyticsSummary(submissions) {
  if (!submissions || submissions.length === 0) {
    return 'No submission data is available yet to generate an analysis.';
  }
  const count = submissions.length;
  return `Based on analysis of ${count} recent submissions, students generally demonstrate strong foundational knowledge but could improve in areas requiring critical analysis. Common mistakes include insufficient examples and surface-level explanations. Teachers should consider focusing on analytical writing skills and providing more practice with open-ended questions. Overall performance trends show improvement over time, with most students scoring in the 70-85% range.`;
}

function generateMockChatResponse(message, isRagMode, contextText) {
  if (isRagMode && contextText) {
    return `Based on the document you submitted, here is what I found relevant to your question "${message}":\n\nThe document discusses several key points related to your query. The main concepts covered include the fundamental principles and their applications. The author provides examples that help illustrate these ideas.\n\nPlease note that this response is based solely on the content of your submitted document.`;
  }
  return `That's a great question! Here's my response to "${message}":\n\nThis topic involves several important considerations. First, it's helpful to understand the foundational concepts. Then, you can apply these principles to specific scenarios. I'd recommend reviewing your course materials for more detailed explanations, and feel free to ask follow-up questions if anything is unclear.`;
}

module.exports = {
  generateMockEvaluation,
  generateMockAssignment,
  generateMockAnalyticsSummary,
  generateMockChatResponse,
};
