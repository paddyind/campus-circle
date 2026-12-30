import React from 'react';
import { Link } from 'react-router-dom';
import { useSelector } from 'react-redux';

// Recorded with infra/demo/record.mjs (made-up people, no sound)
const VIDEOS = [
  {
    id: 'overview',
    title: 'What is CampusCircle?',
    text: "A quick look at a school's events: the list, the calendar and the details of each event.",
  },
  {
    id: 'joining',
    title: 'Joining your school',
    text: "Sign up with your school's join code, add your children, and the school approves you.",
  },
  {
    id: 'parent',
    title: 'For parents',
    text: 'Find an event and register your child. Cancel later if plans change.',
  },
  {
    id: 'interschool',
    title: "Taking part in another school's event",
    text: 'Find an open competition, apply for your child, and see the answer. The host school approves every guest.',
  },
  {
    id: 'admin',
    title: 'For schools',
    text: 'Create an event, set the number of seats, share files and see who is coming.',
  },
];

const TourPage = () => {
  const { token } = useSelector((state) => state.auth);
  return (
    <div className="max-w-4xl mx-auto px-4 sm:px-6 lg:px-8 py-12">
      <h1 className="text-3xl font-bold text-gray-900 mb-3">See how it works</h1>
      <p className="text-gray-600 mb-10">
        Short videos, no sound needed. The people and events in them are made up.
      </p>
      <div className="space-y-10">
        {VIDEOS.map(({ id, title, text }) => (
          <section key={id} id={id} className="bg-white shadow-lg rounded-xl overflow-hidden">
            <video
              className="w-full aspect-video bg-indigo-900"
              controls
              muted
              playsInline
              preload="none"
              poster={`${process.env.PUBLIC_URL}/videos/${id}.jpg`}
              src={`${process.env.PUBLIC_URL}/videos/${id}.mp4`}
              aria-label={`Video: ${title}`}
            />
            <div className="p-6">
              <h2 className="text-xl font-semibold text-gray-900 mb-1">{title}</h2>
              <p className="text-gray-600">{text}</p>
            </div>
          </section>
        ))}
      </div>
      <div className="mt-10 flex flex-col sm:flex-row gap-3 justify-center text-center">
        {!token && (
          <Link to="/login" className="bg-indigo-600 text-white px-6 py-3 rounded-lg font-semibold hover:bg-indigo-700 transition-colors">
            Log in
          </Link>
        )}
        <Link to="/help" className="bg-white border-2 border-indigo-600 text-indigo-600 px-6 py-3 rounded-lg font-semibold hover:bg-indigo-50 transition-colors">
          Questions? See Help
        </Link>
      </div>
    </div>
  );
};

export default TourPage;
